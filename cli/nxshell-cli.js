#!/usr/bin/env node
const path = require('node:path');
const { getStoragePaths, loadSessions } = require('./lib/storage');
const {
  publicSessionList,
  resolveSession,
  filterSessionRecords,
  listSessionRecords,
} = require('./lib/sessions');
const { runSessionCommand, DEFAULT_TIMEOUT_MS, DEFAULT_MAX_OUTPUT_BYTES } = require('./lib/exec');
const { runBastionCommand, stripTerminal } = require('./lib/bastion');
const { startMcpServer, LATEST_PROTOCOL_VERSION } = require('./lib/mcp');

function getVersion() {
  try {
    return require(path.join(__dirname, '..', 'package.json')).version || '1.9.0';
  } catch (e) {
    return '1.9.0';
  }
}

function printHelp() {
  const text = `NxShell CLI ${getVersion()}

Usage:
  nxshell-cli <command> [options]

Commands:
  sessions list [--json] [--query <text>] [--protocol <name>]
      List saved NxShell sessions without secrets.
  sessions show <session> [--json]
      Show one saved session (name, folder/name path, uuid or unique substring).
  exec [--session <session>] <session> [options] -- <command...>
  exec --via <bastion-session> --target <ip-or-host> [options] -- <command...>
      Run a non-interactive command on an SSH or localshell session.
      With --via/--target, log in to an interactive bastion (e.g. Baoleiji),
      select the target host in its menu, then run the command there.
      Options:
        --via, --bastion <s>   Bastion session name/path/uuid
        --target <ip|host>     Target host/IP to select inside the bastion menu
        --timeout <seconds>    Execution timeout (default 60, max 600)
        --max-output <size>    Max stdout/stderr bytes (e.g. 2m, default ${DEFAULT_MAX_OUTPUT_BYTES})
        --pretty               Print a human-friendly formatted result
        --format <mode>        Output format: raw (default), pretty, json
        --json                 Print structured JSON result (alias for --format json)
  mcp [--verbose]
      Start the NxShell MCP server on stdio (newline-delimited JSON-RPC).
  doctor [--json]
      Show config paths and session diagnostics.
  version
  help

Environment:
  NXSHELL_DATA_DIR    Override NxShell data directory (mainly for testing)
  NXSHELL_CLI_DEBUG   Set to 1 for MCP debug logs on stderr

Examples:
  nxshell-cli sessions list
  nxshell-cli exec "罗辑思维堡垒机" -- "uname -a"
  nxshell-cli exec --session LocalShell --json -- "pwd && ls"
  nxshell-cli exec --via Luojilab --target 10.170.128.112 -- "hostname; whoami"
  nxshell-cli mcp
`;
  process.stdout.write(text);
}

function parseSize(value) {
  const match = String(value).trim().toLowerCase().match(/^(\d+(?:\.\d+)?)\s*([kmg]?)b?$/);
  if (!match) return null;
  const base = { '': 1, k: 1024, m: 1024 * 1024, g: 1024 * 1024 * 1024 }[match[2]];
  return Math.round(parseFloat(match[1]) * base);
}

function parseTimeoutSeconds(value) {
  const parsed = Number(String(value).replace(/s$/i, ''));
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.min(Math.max(parsed, 0.1), 600);
}

function normalizePrettyText(text) {
  if (!text) return '';
  return stripTerminal(String(text)).replace(/\n+$/, '');
}

function printPrettyResult(result) {
  const lines = [];
  const sessionLabel = result.session.path || result.session.name || result.session.id;
  lines.push(`Session : ${sessionLabel}${result.viaBastion ? ` -> ${result.target}` : ''}`);
  if (result.viaBastion) {
    lines.push(`Mode    : via bastion (${result.session.host})`);
  }
  lines.push(`Command : ${result.command}`);
  const exitLabel = result.timedOut
    ? 'TIMED OUT'
    : result.exitCode === null
      ? 'NO EXIT CODE'
      : `exit ${result.exitCode}`;
  lines.push(`Result  : ${exitLabel}${result.truncated ? ' (output truncated)' : ''}  [${result.durationMs} ms]`);
  lines.push('');
  lines.push('----- stdout -----');
  const out = normalizePrettyText(result.stdout);
  lines.push(out.length ? out : '(empty)');
  const err = normalizePrettyText(result.stderr);
  if (err.length) {
    lines.push('');
    lines.push('----- stderr -----');
    lines.push(err);
  }
  process.stdout.write(lines.join('\n') + '\n');
}

function formatTable(rows, columns) {
  if (rows.length === 0) return 'No saved sessions.\n';
  const widths = columns.map((col) => Math.max(col.header.length, ...rows.map((row) => String(col.value(row) ?? '').length)));
  const header = columns.map((col, idx) => col.header.padEnd(widths[idx])).join('  ');
  const divider = widths.map((width) => '-'.repeat(width)).join('  ');
  const lines = rows.map((row) => columns.map((col, idx) => String(col.value(row) ?? '').padEnd(widths[idx])).join('  '));
  return [header, divider, ...lines].join('\n') + '\n';
}

function cmdSessions(args) {
  const sub = args[0];
  const rest = args.slice(1);
  if (sub === 'list' || sub === 'ls') {
    let json = false;
    let query = '';
    let protocol = '';
    for (let i = 0; i < rest.length; i++) {
      const arg = rest[i];
      if (arg === '--json') {
        json = true;
      } else if (arg === '--query' || arg === '-q') {
        query = rest[++i] || '';
      } else if (arg === '--protocol' || arg === '-p') {
        protocol = rest[++i] || '';
      } else if (arg === '--help' || arg === '-h') {
        process.stdout.write('Usage: nxshell-cli sessions list [--json] [--query <text>] [--protocol <name>]\n');
        return 0;
      } else {
        throw new Error(`Unknown option for sessions list: ${arg}`);
      }
    }
    const records = filterSessionRecords(listSessionRecords(loadSessions()), { query, protocol });
    const sessions = records.map((record) => record.publicInfo);
    if (json) {
      process.stdout.write(JSON.stringify({ count: sessions.length, sessions }, null, 2) + '\n');
    } else {
      process.stdout.write(formatTable(sessions, [
        { header: 'NAME', value: (s) => s.name },
        { header: 'PROTOCOL', value: (s) => s.protocol },
        { header: 'TARGET', value: (s) => s.target },
        { header: 'USER', value: (s) => s.username },
        { header: 'PATH', value: (s) => s.path },
        { header: 'ID', value: (s) => s.id },
      ]));
    }
    return 0;
  }

  if (sub === 'show' || sub === 'get') {
    let json = false;
    let query = '';
    for (const arg of rest) {
      if (arg === '--json') {
        json = true;
      } else if (arg === '--help' || arg === '-h') {
        process.stdout.write('Usage: nxshell-cli sessions show <session> [--json]\n');
        return 0;
      } else if (!query) {
        query = arg;
      } else {
        throw new Error(`Unexpected argument: ${arg}`);
      }
    }
    if (!query) {
      throw new Error('Usage: nxshell-cli sessions show <session> [--json]');
    }
    const record = resolveSession(query);
    process.stdout.write(JSON.stringify(record.publicInfo, null, 2) + '\n');
    return 0;
  }

  throw new Error('Usage: nxshell-cli sessions <list|show> [options]');
}

async function cmdExec(args) {
  let outputFormat = 'raw';
  let outputFormatSet = false;
  const setFormat = (fmt) => {
    const normalized = fmt === 'text' ? 'raw' : fmt;
    if (!['raw', 'pretty', 'json'].includes(normalized)) {
      throw new Error(`Invalid format "${fmt}" (expected raw, pretty or json)`);
    }
    if (outputFormatSet && outputFormat !== normalized) {
      throw new Error('Conflicting output format options');
    }
    outputFormat = normalized;
    outputFormatSet = true;
  };
  let timeoutSeconds = DEFAULT_TIMEOUT_MS / 1000;
  let maxOutputBytes = DEFAULT_MAX_OUTPUT_BYTES;
  let sessionQuery = '';
  let viaQuery = '';
  let targetHost = '';
  const commandParts = [];
  let afterDoubleDash = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (afterDoubleDash) {
      commandParts.push(arg);
      continue;
    }
    if (arg === '--') {
      afterDoubleDash = true;
    } else if (arg === '--json') {
      setFormat('json');
    } else if (arg === '--pretty') {
      setFormat('pretty');
    } else if (arg === '--format') {
      setFormat(args[++i] || '');
    } else if (arg === '--session' || arg === '-s') {
      sessionQuery = args[++i] || '';
    } else if (arg === '--via' || arg === '--bastion') {
      viaQuery = args[++i] || '';
    } else if (arg === '--target' || arg === '--target-host') {
      targetHost = args[++i] || '';
    } else if (arg === '--timeout' || arg === '-t') {
      const parsed = parseTimeoutSeconds(args[++i]);
      if (parsed === null) throw new Error('Invalid --timeout value (seconds)');
      timeoutSeconds = parsed;
    } else if (arg === '--max-output') {
      const parsed = parseSize(args[++i]);
      if (!parsed || parsed < 1) throw new Error('Invalid --max-output value');
      maxOutputBytes = parsed;
    } else if (arg === '--help' || arg === '-h') {
      printHelp();
      return 0;
    } else if (!sessionQuery && !viaQuery) {
      sessionQuery = arg;
    } else {
      commandParts.push(arg);
    }
  }

  if (viaQuery) {
    if (sessionQuery) {
      throw new Error('Cannot combine a target session with --via; use --via <bastion> --target <host>');
    }
    if (!targetHost.trim()) {
      throw new Error('--target <ip-or-host> is required when using --via <bastion>');
    }
  } else {
    if (targetHost) {
      throw new Error('--target can only be used together with --via <bastion>');
    }
    if (!sessionQuery) {
      throw new Error('Session is required: nxshell-cli exec <session> -- <command>');
    }
  }
  const command = commandParts.join(' ');
  if (!command.trim()) {
    throw new Error('Command is required: nxshell-cli exec <session> -- <command>');
  }

  let record = null;
  try {
    record = resolveSession(viaQuery || sessionQuery);
    const runOptions = {
      timeoutMs: Math.round(timeoutSeconds * 1000),
      maxOutputBytes,
    };
    const result = viaQuery
      ? await runBastionCommand(record, targetHost, command, runOptions)
      : await runSessionCommand(record, command, runOptions);
    if (outputFormat === 'json') {
      process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    } else if (outputFormat === 'pretty') {
      printPrettyResult(result);
    } else {
      if (result.stdout) process.stdout.write(result.stdout);
      if (result.stderr) process.stderr.write(result.stderr);
      if (result.truncated) {
        process.stderr.write(`\n[nxshell-cli] output truncated at ${maxOutputBytes} bytes\n`);
      }
      if (result.timedOut) {
        process.stderr.write(`\n[nxshell-cli] command timed out after ${timeoutSeconds}s\n`);
      }
    }
    if (typeof result.exitCode === 'number') return result.exitCode;
    return result.timedOut ? 124 : 1;
  } catch (e) {
    if (outputFormat === 'json') {
      process.stdout.write(JSON.stringify({
        error: e.message || String(e),
        session: record ? record.publicInfo : undefined,
        target: targetHost || undefined,
        command,
      }, null, 2) + '\n');
    } else {
      process.stderr.write(`nxshell-cli: ${e.message || String(e)}\n`);
    }
    return 1;
  }
}

function cmdDoctor(args) {
  const json = args.includes('--json');
  const paths = getStoragePaths();
  let sessionsCount = 0;
  let error = null;
  try {
    sessionsCount = publicSessionList(loadSessions()).length;
  } catch (e) {
    error = e.message || String(e);
  }
  const info = {
    version: getVersion(),
    platform: process.platform,
    arch: process.arch,
    node: process.versions.node,
    electron: process.versions.electron || null,
    ...paths,
    sessionsCount,
    error,
    supportedExecProtocols: ['ssh', 'localshell'],
    mcpProtocolVersion: LATEST_PROTOCOL_VERSION,
  };
  if (json) {
    process.stdout.write(JSON.stringify(info, null, 2) + '\n');
  } else {
    for (const [key, value] of Object.entries(info)) {
      process.stdout.write(`${key}: ${Array.isArray(value) ? value.join(', ') : value ?? ''}\n`);
    }
  }
  return error ? 1 : 0;
}

async function main(argv) {
  const args = argv.slice(2);
  const command = args[0];
  if (!command || command === 'help' || command === '--help' || command === '-h') {
    printHelp();
    return 0;
  }
  if (command === 'version' || command === '--version' || command === '-v') {
    process.stdout.write(`${getVersion()}\n`);
    return 0;
  }
  if (command === 'sessions') {
    return cmdSessions(args.slice(1));
  }
  if (command === 'exec') {
    return await cmdExec(args.slice(1));
  }
  if (command === 'doctor') {
    return cmdDoctor(args.slice(1));
  }
  if (command === 'mcp') {
    const verbose = args.includes('--verbose') || args.includes('-v');
    startMcpServer({ verbose });
    return new Promise((resolve) => {
      process.stdin.on('end', () => resolve(0));
      process.stdin.on('close', () => resolve(0));
    });
  }
  throw new Error(`Unknown command: ${command}`);
}

main(process.argv)
  .then((code) => {
    if (typeof code === 'number') process.exitCode = code;
  })
  .catch((e) => {
    process.stderr.write(`nxshell-cli: ${e && e.message ? e.message : String(e)}\n`);
    process.exitCode = 1;
  });
