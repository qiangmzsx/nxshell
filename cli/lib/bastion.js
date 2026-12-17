const crypto = require('node:crypto');
const { connectSsh, DEFAULT_TIMEOUT_MS, DEFAULT_MAX_OUTPUT_BYTES } = require('./exec');

class TimeoutError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TimeoutError';
    this.code = 'ETIMEDOUT';
  }
}

function stripTerminal(text) {
  return text
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '')
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/\x1b[@-Z\\-_]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '');
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function truncateUtf8(text, maxBytes) {
  const buf = Buffer.from(text, 'utf8');
  if (buf.length <= maxBytes) {
    return { text, truncated: false };
  }
  return { text: buf.subarray(0, maxBytes).toString('utf8'), truncated: true };
}

function openShell(client) {
  return new Promise((resolve, reject) => {
    try {
      client.shell(
        { term: 'xterm-256color', cols: 200, rows: 50, width: 0, height: 0 },
        (err, stream) => {
          if (err) reject(err);
          else resolve(stream);
        }
      );
    } catch (e) {
      reject(e);
    }
  });
}

/**
 * Run a command on a target host through a menu-driven SSH bastion such as Baoleiji.
 *
 * Flow:
 *   1. Open the bastion via SSH and start an interactive PTY shell.
 *   2. Navigate the "select IP" menu (option I -> target IP -> target entry number).
 *   3. Wait for the target shell prompt, disable local echo, and run the command with
 *      a sentinel to capture output and the real exit code.
 */
async function runBastionCommand(record, target, command, options = {}) {
  if (!record || !record.publicInfo) {
    throw new Error('Invalid bastion session record');
  }
  if (record.publicInfo.protocol !== 'ssh') {
    throw new Error(`Bastion session must use SSH protocol (got "${record.publicInfo.protocol}")`);
  }
  if (typeof target !== 'string' || !target.trim()) {
    throw new Error('Target IP/host is required for --via bastion mode');
  }
  if (typeof command !== 'string' || !command.trim()) {
    throw new Error('Command is required');
  }

  const targetHost = target.trim();
  const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
  const maxOutputBytes = options.maxOutputBytes || DEFAULT_MAX_OUTPUT_BYTES;
  const startedAt = Date.now();
  const deadline = startedAt + timeoutMs;

  const remaining = () => Math.max(1, deadline - Date.now());
  const resultBase = () => ({
    session: record.publicInfo,
    target: targetHost,
    viaBastion: true,
    command,
    stdout: '',
    stderr: '',
    exitCode: null,
    signal: null,
    timedOut: false,
    truncated: false,
    durationMs: Date.now() - startedAt,
  });

  const client = await connectSsh(record.rawConfig, timeoutMs);
  client.on('error', () => {
    // Errors after connect are surfaced via the shell channel / waiters.
  });
  let stream = null;
  let rawBuffer = '';
  let plainBuffer = '';
  const waiters = [];

  const resetBuffer = () => {
    rawBuffer = '';
    plainBuffer = '';
  };

  const updatePlain = () => {
    // Bound memory while keeping the tail needed for prompt/marker matching.
    if (rawBuffer.length > 4 * 1024 * 1024) {
      rawBuffer = rawBuffer.slice(-2 * 1024 * 1024);
    }
    plainBuffer = stripTerminal(rawBuffer);
  };

  const notifyWaiters = () => {
    for (let i = waiters.length - 1; i >= 0; i--) {
      const waiter = waiters[i];
      const slice = plainBuffer.slice(waiter.from);
      const match = waiter.regex.exec(slice);
      if (match) {
        clearTimeout(waiter.timer);
        waiters.splice(i, 1);
        waiter.resolve({ match, slice });
      }
    }
  };

  const cleanup = () => {
    for (const waiter of waiters.splice(0)) {
      clearTimeout(waiter.timer);
      waiter.reject(new Error('Bastion session closed'));
    }
    try {
      if (stream) stream.close();
    } catch (e) {
      // Ignore.
    }
    try {
      client.end();
    } catch (e) {
      // Ignore.
    }
  };

  const waitFor = (regex, timeout, from = 0) => {
    updatePlain();
    const existing = regex.exec(plainBuffer.slice(from));
    if (existing) {
      return Promise.resolve({ match: existing, slice: plainBuffer.slice(from) });
    }
    return new Promise((resolve, reject) => {
      const waiter = {
        regex,
        from,
        resolve,
        reject,
        timer: setTimeout(() => {
          const idx = waiters.indexOf(waiter);
          if (idx >= 0) waiters.splice(idx, 1);
          reject(new TimeoutError('Timed out waiting for bastion response'));
        }, Math.max(1, Math.min(timeout, remaining()))),
      };
      waiters.push(waiter);
    });
  };

  try {
    stream = await openShell(client);
    stream.on('data', (chunk) => {
      rawBuffer += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
      updatePlain();
      notifyWaiters();
    });
    stream.on('error', (err) => {
      for (const waiter of waiters.splice(0)) {
        clearTimeout(waiter.timer);
        waiter.reject(err);
      }
    });
    stream.on('close', () => {
      for (const waiter of waiters.splice(0)) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error('Bastion shell channel closed'));
      }
    });

    // 1. Wait for the initial menu.
    await waitFor(/Input:\s*$/, Math.min(15000, remaining()), 0);

    let targetMenuMatch = new RegExp(`\\[(\\d+)\\]\\s*${escapeRegExp(targetHost)}`).exec(plainBuffer);
    if (!targetMenuMatch) {
      // 2. Choose "IP Address", then type the target IP/host.
      resetBuffer();
      stream.write('I\n');
      await waitFor(/Input IP Address:\s*$/, Math.min(8000, remaining()), 0);

      resetBuffer();
      stream.write(targetHost + '\n');

      const targetRegex = new RegExp(`\\[(\\d+)\\]\\s*${escapeRegExp(targetHost)}`);
      try {
        const { match } = await waitFor(targetRegex, Math.min(10000, remaining()), 0);
        targetMenuMatch = match;
      } catch (e) {
        if (e instanceof TimeoutError) {
          throw new Error(`Target "${targetHost}" did not appear in bastion host selection menu`);
        }
        throw e;
      }
    }

    const menuIndex = targetMenuMatch[1];

    // 3. Select the matching host entry.
    resetBuffer();
    stream.write(menuIndex + '\n');
    await waitFor(/(?:^|\n)[^\n]*[$#%]\s*$/, Math.min(15000, remaining()), 0);

    // 4. Disable echo so captured output only contains real command output.
    resetBuffer();
    stream.write('stty -echo\n');
    try {
      await waitFor(/(?:^|\n)[^\n]*[$#%]\s*$/, Math.min(4000, remaining()), 0);
    } catch (e) {
      if (!(e instanceof TimeoutError)) throw e;
      // Some shells may not emit a recognizable prompt after stty; continue anyway.
    }

    // 5. Run the command with sentinels in one compound line.
    const id = crypto.randomBytes(8).toString('hex');
    const beginMarker = `__NXSHELL_BEGIN_${id}__`;
    const endMarker = `__NXSHELL_END_${id}__`;
    const commandB64 = Buffer.from(command, 'utf8').toString('base64');
    const remoteLine = [
      `printf '%s\\n' '${beginMarker}'`,
      `__nx_cmd_b64='${commandB64}'`,
      `__nx_cmd=$(printf '%s' "$__nx_cmd_b64" | base64 -d 2>/dev/null || printf '%s' "$__nx_cmd_b64" | base64 -D)`,
      'eval "$__nx_cmd"',
      '__nx_ec=$?',
      `printf '%s:%s\\n' '${endMarker}' "$__nx_ec"`,
    ].join('; ');

    resetBuffer();
    stream.write(remoteLine + '\n');

    const endRegex = new RegExp(`${endMarker}:(\\d+)`);
    await waitFor(endRegex, remaining(), 0);

    updatePlain();
    const endMarkerMatch = endRegex.exec(plainBuffer);
    const endIndex = endMarkerMatch ? endMarkerMatch.index : plainBuffer.length;
    const beginIndex = plainBuffer.lastIndexOf(beginMarker, endIndex);
    let output = '';
    if (beginIndex >= 0) {
      let outputStart = beginIndex + beginMarker.length;
      if (plainBuffer[outputStart] === '\n') outputStart += 1;
      output = plainBuffer.slice(outputStart, endIndex);
    } else {
      output = plainBuffer.slice(0, endIndex);
    }

    const limited = truncateUtf8(output, maxOutputBytes);
    const endCodeMatch = new RegExp(`${endMarker}:(\\d+)`).exec(plainBuffer);
    const exitCode = endCodeMatch ? parseInt(endCodeMatch[1], 10) : NaN;

    try {
      stream.write('exit\n');
    } catch (e) {
      // Ignore.
    }

    return {
      ...resultBase(),
      stdout: limited.text,
      stderr: '',
      exitCode: Number.isNaN(exitCode) ? null : exitCode,
      truncated: limited.truncated,
      durationMs: Date.now() - startedAt,
    };
  } catch (e) {
    if (e instanceof TimeoutError) {
      return {
        ...resultBase(),
        stdout: '',
        timedOut: true,
        durationMs: Date.now() - startedAt,
      };
    }
    throw e;
  } finally {
    cleanup();
  }
}

module.exports = {
  runBastionCommand,
  stripTerminal,
  TimeoutError,
};
