const readline = require('node:readline');
const path = require('node:path');
const { loadSessions } = require('./storage');
const {
  listSessionRecords,
  publicSessionList,
  resolveSession,
  filterSessionRecords,
} = require('./sessions');
const { runSessionCommand, DEFAULT_TIMEOUT_MS, DEFAULT_MAX_OUTPUT_BYTES } = require('./exec');
const { runBastionCommand } = require('./bastion');

const LATEST_PROTOCOL_VERSION = '2025-06-18';

const TOOLS = [
  {
    name: 'nxshell_list_sessions',
    description: 'List saved NxShell sessions (SSH and local shell). Passwords, keys and passphrases are never returned.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Optional case-insensitive filter on session name, path, host, username or id.',
        },
        protocol: {
          type: 'string',
          description: 'Optional protocol filter, for example "ssh" or "localshell".',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'nxshell_get_session',
    description: 'Show metadata for one saved NxShell session selected by name, folder/name path or uuid.',
    inputSchema: {
      type: 'object',
      properties: {
        session: {
          type: 'string',
          description: 'Session name, folder/name path, uuid or unique substring.',
        },
      },
      required: ['session'],
      additionalProperties: false,
    },
  },
  {
    name: 'nxshell_run_command',
    description: 'Run a non-interactive command on a saved NxShell session (SSH or local shell) and return stdout, stderr and exit code.',
    inputSchema: {
      type: 'object',
      properties: {
        session: {
          type: 'string',
          description: 'Session name, folder/name path, uuid or unique substring.',
        },
        command: {
          type: 'string',
          description: 'Shell command to execute on the remote host (or locally for a localshell session).',
        },
        timeoutSeconds: {
          type: 'number',
          description: 'Optional execution timeout in seconds (default 60, max 600).',
          minimum: 1,
          maximum: 600,
        },
        maxOutputBytes: {
          type: 'number',
          description: 'Optional output cap for stdout and stderr separately (default 2 MiB).',
          minimum: 1024,
          maximum: 10485760,
        },
      },
      required: ['session', 'command'],
      additionalProperties: false,
    },
  },
  {
    name: 'nxshell_run_via_bastion',
    description: 'Run a command on a target host through an interactive SSH bastion/gateway (such as Baoleiji) that presents a host selection menu. The CLI logs in to the bastion session, selects the target IP/host, and runs the command there.',
    inputSchema: {
      type: 'object',
      properties: {
        bastion: {
          type: 'string',
          description: 'Saved NxShell bastion session name, path, uuid or unique substring (for example "Luojilab").',
        },
        target: {
          type: 'string',
          description: 'Target IP address or hostname to choose in the bastion menu (for example "10.170.128.112").',
        },
        command: {
          type: 'string',
          description: 'Shell command to execute on the target host.',
        },
        timeoutSeconds: {
          type: 'number',
          description: 'Optional execution timeout in seconds (default 60, max 600).',
          minimum: 1,
          maximum: 600,
        },
        maxOutputBytes: {
          type: 'number',
          description: 'Optional output cap for stdout (default 2 MiB).',
          minimum: 1024,
          maximum: 10485760,
        },
      },
      required: ['bastion', 'target', 'command'],
      additionalProperties: false,
    },
  },
];

function getVersion() {
  try {
    return require(path.join(__dirname, '..', '..', 'package.json')).version || '1.9.0';
  } catch (e) {
    return '1.9.0';
  }
}

function toolResult(result, isError = false) {
  const text = typeof result === 'string' ? result : JSON.stringify(result, null, 2);
  const response = {
    content: [{ type: 'text', text }],
    isError,
  };
  if (!isError && result && typeof result === 'object') {
    response.structuredContent = result;
  }
  return response;
}

function normalizeToolError(err) {
  return toolResult({ error: err && err.message ? err.message : String(err) }, true);
}

async function callTool(name, args) {
  const input = args && typeof args === 'object' ? args : {};
  switch (name) {
    case 'nxshell_list_sessions': {
      const records = filterSessionRecords(listSessionRecords(loadSessions()), {
        query: input.query,
        protocol: input.protocol,
      });
      const sessions = records.map((record) => record.publicInfo);
      return toolResult({ count: sessions.length, sessions });
    }
    case 'nxshell_get_session': {
      if (typeof input.session !== 'string' || !input.session.trim()) {
        throw new Error('Argument "session" is required');
      }
      const record = resolveSession(input.session);
      return toolResult({ session: record.publicInfo });
    }
    case 'nxshell_run_command': {
      if (typeof input.session !== 'string' || !input.session.trim()) {
        throw new Error('Argument "session" is required');
      }
      if (typeof input.command !== 'string' || !input.command.trim()) {
        throw new Error('Argument "command" is required');
      }
      const timeoutSeconds = Number.isFinite(Number(input.timeoutSeconds))
        ? Math.min(Math.max(Number(input.timeoutSeconds), 1), 600)
        : DEFAULT_TIMEOUT_MS / 1000;
      const maxOutputBytes = Number.isFinite(Number(input.maxOutputBytes))
        ? Math.min(Math.max(Number(input.maxOutputBytes), 1024), 10 * 1024 * 1024)
        : DEFAULT_MAX_OUTPUT_BYTES;
      const record = resolveSession(input.session);
      const result = await runSessionCommand(record, input.command, {
        timeoutMs: Math.round(timeoutSeconds * 1000),
        maxOutputBytes,
      });
      return toolResult(result);
    }
    case 'nxshell_run_via_bastion': {
      if (typeof input.bastion !== 'string' || !input.bastion.trim()) {
        throw new Error('Argument "bastion" is required');
      }
      if (typeof input.target !== 'string' || !input.target.trim()) {
        throw new Error('Argument "target" is required');
      }
      if (typeof input.command !== 'string' || !input.command.trim()) {
        throw new Error('Argument "command" is required');
      }
      const timeoutSeconds = Number.isFinite(Number(input.timeoutSeconds))
        ? Math.min(Math.max(Number(input.timeoutSeconds), 1), 600)
        : DEFAULT_TIMEOUT_MS / 1000;
      const maxOutputBytes = Number.isFinite(Number(input.maxOutputBytes))
        ? Math.min(Math.max(Number(input.maxOutputBytes), 1024), 10 * 1024 * 1024)
        : DEFAULT_MAX_OUTPUT_BYTES;
      const record = resolveSession(input.bastion);
      const result = await runBastionCommand(record, input.target, input.command, {
        timeoutMs: Math.round(timeoutSeconds * 1000),
        maxOutputBytes,
      });
      return toolResult(result);
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function createMcpMessageHandler(options = {}) {
  const verbose = options.verbose || process.env.NXSHELL_CLI_DEBUG === '1';

  async function handleMessage(message) {
    if (!message || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
      if (message && message.id !== undefined) {
        return {
          jsonrpc: '2.0',
          id: message.id,
          error: { code: -32600, message: 'Invalid Request' },
        };
      }
      return null;
    }

    const { id, method, params } = message;
    const isNotification = id === undefined || id === null;

    try {
      let result;
      switch (method) {
        case 'initialize': {
          const requested = params && typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
          result = {
            protocolVersion: requested || LATEST_PROTOCOL_VERSION,
            capabilities: {
              tools: { listChanged: false },
            },
            serverInfo: {
              name: 'nxshell',
              version: getVersion(),
            },
            instructions: [
              'Use nxshell_list_sessions to discover saved NxShell sessions.',
              'Use nxshell_run_command with a session name/path/uuid and a shell command to execute it.',
              'For menu-driven SSH bastions (Baoleiji), use nxshell_run_via_bastion with bastion, target IP and command.',
              'Secrets (passwords, private keys) are never returned by these tools.',
              'Prefer non-interactive commands (for example add -y / </dev/null where needed).',
            ].join(' '),
          };
          break;
        }
        case 'ping':
          result = {};
          break;
        case 'tools/list':
          result = { tools: TOOLS };
          break;
        case 'tools/call': {
          const toolName = params && params.name;
          if (!toolName) {
            result = toolResult({ error: 'Missing tool name' }, true);
            break;
          }
          try {
            result = await callTool(toolName, params.arguments);
          } catch (e) {
            result = normalizeToolError(e);
          }
          break;
        }
        case 'notifications/initialized':
        case 'notifications/cancelled':
        case 'logging/setLevel':
          result = {};
          break;
        default:
          if (isNotification) return null;
          return {
            jsonrpc: '2.0',
            id,
            error: { code: -32601, message: `Method not found: ${method}` },
          };
      }

      if (isNotification) {
        return null;
      }
      if (verbose) {
        process.stderr.write(`[nxshell-mcp] ${method}${params && params.name ? ` (${params.name})` : ''}\n`);
      }
      return { jsonrpc: '2.0', id, result };
    } catch (e) {
      if (isNotification) return null;
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32603, message: e && e.message ? e.message : String(e) },
      };
    }
  }

  return handleMessage;
}

function startMcpServer(options = {}) {
  const handleMessage = createMcpMessageHandler(options);
  const input = options.input || process.stdin;
  const output = options.output || process.stdout;
  const rl = readline.createInterface({ input, crlfDelay: Infinity });

  const send = (response) => {
    if (!response) return;
    output.write(JSON.stringify(response) + '\n');
  };

  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch (e) {
      send({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error' },
      });
      return;
    }
    if (Array.isArray(parsed)) {
      Promise.all(parsed.map((message) => handleMessage(message))).then((responses) => {
        for (const response of responses) send(response);
      });
      return;
    }
    Promise.resolve(handleMessage(parsed)).then(send).catch((e) => {
      if (parsed && parsed.id !== undefined && parsed.id !== null) {
        send({
          jsonrpc: '2.0',
          id: parsed.id,
          error: { code: -32603, message: e && e.message ? e.message : String(e) },
        });
      }
    });
  });

  rl.on('close', () => {
    if (options.onClose) options.onClose();
  });

  return rl;
}

module.exports = {
  LATEST_PROTOCOL_VERSION,
  TOOLS,
  createMcpMessageHandler,
  startMcpServer,
};
