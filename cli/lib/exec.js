const os = require('node:os');
const { spawn } = require('node:child_process');
const { Client } = require('nxshell-ssh2');

const DEFAULT_TIMEOUT_MS = 60 * 1000;
const DEFAULT_MAX_OUTPUT_BYTES = 2 * 1024 * 1024;

// Same algorithm list as the desktop app, required for older SSH servers.
const SSH_ALGORITHMS = {
  kex: [
    'diffie-hellman-group14-sha256',
    'diffie-hellman-group16-sha512',
    'diffie-hellman-group18-sha512',
    'ecdh-sha2-nistp256',
    'ecdh-sha2-nistp384',
    'ecdh-sha2-nistp521',
    'diffie-hellman-group-exchange-sha256',
    'diffie-hellman-group14-sha1',
    'diffie-hellman-group1-sha1',
    'diffie-hellman-group-exchange-sha1',
  ],
  cipher: [
    'aes128-ctr',
    'aes192-ctr',
    'aes256-ctr',
    'aes128-gcm',
    'aes128-gcm@openssh.com',
    'aes256-gcm',
    'aes256-gcm@openssh.com',
    'aes256-cbc',
    'aes192-cbc',
    'aes128-cbc',
    'blowfish-cbc',
    '3des-cbc',
    'arcfour256',
    'arcfour128',
    'cast128-cbc',
    'arcfour',
  ],
  serverHostKey: [
    'ssh-ed25519',
    'ssh-rsa',
    'ecdsa-sha2-nistp256',
    'ecdsa-sha2-nistp384',
    'ecdsa-sha2-nistp521',
    'ssh-dss',
  ],
  hmac: [
    'hmac-sha2-256',
    'hmac-sha2-512',
    'hmac-sha1',
    'hmac-md5',
    'hmac-sha2-256-96',
    'hmac-sha2-512-96',
    'hmac-ripemd160',
    'hmac-sha1-96',
    'hmac-md5-96',
  ],
};

function createOutputCollector(maxOutputBytes) {
  const chunks = [];
  let size = 0;
  let truncated = false;
  return {
    push(chunk) {
      if (!chunk || chunk.length === 0) return;
      if (size >= maxOutputBytes) {
        truncated = true;
        return;
      }
      const remaining = maxOutputBytes - size;
      if (chunk.length > remaining) {
        chunks.push(chunk.subarray(0, remaining));
        size += remaining;
        truncated = true;
      } else {
        chunks.push(chunk);
        size += chunk.length;
      }
    },
    toString() {
      return Buffer.concat(chunks).toString('utf8');
    },
    get truncated() {
      return truncated;
    },
  };
}

function buildSshAuthOptions(config) {
  const authType = String(config.authType || '').toLowerCase();
  if (authType === 'cert') {
    if (!config.cert) {
      throw new Error('Saved SSH session uses key authentication but has no private key');
    }
    const auth = { privateKey: config.cert };
    if (config.passphrase) auth.passphrase = config.passphrase;
    return auth;
  }
  if (authType === 'password') {
    if (config.password === undefined || config.password === null) {
      throw new Error('Saved SSH session uses password authentication but has no password');
    }
    return { password: config.password };
  }
  if (authType === 'keyboard-interactive' || authType === 'keyboardinteractive') {
    throw new Error('SSH keyboard-interactive authentication is not supported by nxshell-cli; use password or key authentication');
  }
  if (config.cert) {
    const auth = { privateKey: config.cert };
    if (config.passphrase) auth.passphrase = config.passphrase;
    return auth;
  }
  if (config.password !== undefined && config.password !== null) {
    return { password: config.password };
  }
  throw new Error(`Unsupported SSH authType: ${config.authType || '(empty)'}`);
}

function connectSsh(config, timeoutMs) {
  return new Promise((resolve, reject) => {
    const host = String(config.hostAddress || '').trim();
    if (!host) {
      reject(new Error('Saved SSH session has no host address'));
      return;
    }
    if (config.proxy === 'socksv5') {
      reject(new Error('SSH sessions configured with socksv5 proxy are not supported by nxshell-cli yet'));
      return;
    }

    const client = new Client();
    let settled = false;
    const username = config.username || os.userInfo().username;
    const connectTimeout = Math.min(Math.max(Number(config.readyTimeout) || 20000, 1000), Math.max(timeoutMs, 1000));

    let authOptions;
    try {
      authOptions = buildSshAuthOptions(config);
    } catch (e) {
      reject(e);
      return;
    }

    const options = {
      host,
      port: Number(config.hostPort) || 22,
      username,
      readyTimeout: connectTimeout,
      keepaliveInterval: Number(config.keepAliveInterval) ? Number(config.keepAliveInterval) * 1000 : 5000,
      keepaliveCountMax: Number(config.keepAliveCountMax) || 3,
      algorithms: SSH_ALGORITHMS,
      ...authOptions,
    };

    const cleanup = () => {
      client.removeListener('ready', onReady);
      client.removeListener('error', onError);
      client.removeListener('close', onClose);
    };
    const onReady = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(client);
    };
    const onError = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };
    const onClose = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('SSH connection closed before becoming ready'));
    };

    client.on('ready', onReady);
    client.on('error', onError);
    client.on('close', onClose);
    client.on('keyboard-interactive', (name, instructions, lang, prompts, finish) => {
      // No interactive fallback in CLI; abort authentication cleanly.
      finish([]);
    });

    try {
      client.connect(options);
    } catch (e) {
      onError(e);
    }
  });
}

async function runSshCommand(record, command, options = {}) {
  const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
  const maxOutputBytes = options.maxOutputBytes || DEFAULT_MAX_OUTPUT_BYTES;
  const startedAt = Date.now();
  const client = await connectSsh(record.rawConfig, timeoutMs);

  return await new Promise((resolve, reject) => {
    let done = false;
    const stdout = createOutputCollector(maxOutputBytes);
    const stderr = createOutputCollector(maxOutputBytes);
    let streamRef = null;
    let timer = null;

    const finish = (result) => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      try {
        client.end();
      } catch (e) {
        // Ignore close errors.
      }
      resolve({
        session: record.publicInfo,
        command,
        stdout: stdout.toString(),
        stderr: stderr.toString(),
        exitCode: result.exitCode,
        signal: result.signal || null,
        timedOut: Boolean(result.timedOut),
        truncated: stdout.truncated || stderr.truncated,
        durationMs: Date.now() - startedAt,
      });
    };

    const fail = (err) => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      try {
        client.end();
      } catch (e) {
        // Ignore close errors.
      }
      reject(err);
    };

    timer = setTimeout(() => {
      try {
        if (streamRef) streamRef.close();
      } catch (e) {
        // Ignore stream close errors.
      }
      finish({ exitCode: null, timedOut: true });
    }, timeoutMs);

    client.on('error', fail);
    client.on('close', () => {
      if (!done) {
        finish({ exitCode: null });
      }
    });

    try {
      client.exec(command, (err, stream) => {
        if (err) {
          fail(err);
          return;
        }
        streamRef = stream;
        if (stream.stderr) {
          stream.stderr.on('data', (chunk) => stderr.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        }
        stream.on('data', (chunk) => stdout.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        stream.on('close', (code, signal) => {
          finish({
            exitCode: typeof code === 'number' ? code : null,
            signal: signal ? String(signal) : null,
          });
        });
        stream.on('error', fail);
      });
    } catch (e) {
      fail(e);
    }
  });
}

async function runLocalCommand(record, command, options = {}) {
  const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
  const maxOutputBytes = options.maxOutputBytes || DEFAULT_MAX_OUTPUT_BYTES;
  const startedAt = Date.now();
  const shell = process.env.SHELL || (process.platform === 'darwin' ? '/bin/zsh' : '/bin/bash');
  const cwd = (record.rawConfig && record.rawConfig.cwd) || os.homedir();
  const useProcessGroup = process.platform !== 'win32';

  return await new Promise((resolve, reject) => {
    let done = false;
    const stdout = createOutputCollector(maxOutputBytes);
    const stderr = createOutputCollector(maxOutputBytes);
    let child;
    let timer = null;

    const cleanup = () => {
      if (timer) clearTimeout(timer);
      timer = null;
    };

    try {
      child = spawn(shell, ['-lc', command], {
        cwd,
        env: {
          ...process.env,
          TERM: process.env.TERM || 'dumb',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: useProcessGroup,
      });
    } catch (e) {
      reject(e);
      return;
    }

    const finish = (result) => {
      if (done) return;
      done = true;
      cleanup();
      resolve({
        session: record.publicInfo,
        command,
        stdout: stdout.toString(),
        stderr: stderr.toString(),
        exitCode: result.exitCode,
        signal: result.signal || null,
        timedOut: Boolean(result.timedOut),
        truncated: stdout.truncated || stderr.truncated,
        durationMs: Date.now() - startedAt,
      });
    };

    const fail = (err) => {
      if (done) return;
      done = true;
      cleanup();
      reject(err);
    };

    const killChild = () => {
      if (!child || !child.pid) return;
      try {
        if (useProcessGroup) {
          process.kill(-child.pid, 'SIGKILL');
        } else {
          child.kill('SIGKILL');
        }
      } catch (e) {
        try {
          child.kill('SIGKILL');
        } catch (e2) {
          // Ignore.
        }
      }
    };

    timer = setTimeout(() => {
      killChild();
      finish({ exitCode: null, timedOut: true });
    }, timeoutMs);

    child.stdout.on('data', (chunk) => stdout.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    child.stderr.on('data', (chunk) => stderr.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    child.on('error', fail);
    child.on('close', (code, signal) => {
      finish({
        exitCode: typeof code === 'number' ? code : null,
        signal: signal ? String(signal) : null,
      });
    });
  });
}

async function runSessionCommand(record, command, options = {}) {
  if (!record || !record.publicInfo) {
    throw new Error('Invalid session record');
  }
  if (typeof command !== 'string' || command.trim() === '') {
    throw new Error('Command is required');
  }
  const protocol = record.publicInfo.protocol;
  if (protocol === 'ssh') {
    return await runSshCommand(record, command, options);
  }
  if (protocol === 'localshell') {
    return await runLocalCommand(record, command, options);
  }
  throw new Error(`Session "${record.publicInfo.path || record.publicInfo.name}" uses unsupported protocol "${protocol}" (supported: ssh, localshell)`);
}

module.exports = {
  DEFAULT_TIMEOUT_MS,
  DEFAULT_MAX_OUTPUT_BYTES,
  connectSsh,
  runSessionCommand,
  runSshCommand,
  runLocalCommand,
};
