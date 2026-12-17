const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const readline = require('node:readline');
const { encrypt } = require('../shell/common/utils/encrypt.js');
const { Server } = require('nxshell-ssh2');

const repoRoot = path.resolve(__dirname, '..');
const cliPath = path.join(repoRoot, 'cli', 'nxshell-cli.js');

function writeStorageFile(filePath, value) {
  const encrypted = encrypt(JSON.stringify(JSON.stringify(value)));
  fs.writeFileSync(filePath, JSON.stringify(encrypted));
}

function makeFixtureDataDir(extraSessions) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nxshell-cli-test-'));
  const sessions = [
    {
      name: 'Folder',
      type: 'folder',
      config: null,
      description: '',
      uuid: 'folder-uuid',
      subSessions: [
        {
          name: 'SSH Test',
          type: 'node',
          description: 'fixture ssh',
          uuid: 'ssh-uuid-1',
          config: {
            sessType: 'ssh',
            protocal: 'ssh',
            theme: 'dark',
            hostName: 'SSH Test',
            hostAddress: '127.0.0.1',
            hostPort: '2222',
            username: 'alice',
            password: 'super-secret-password',
            authType: 'password',
            osType: 'auto',
          },
        },
      ],
    },
    {
      name: 'LocalShell',
      type: 'node',
      description: 'fixture local',
      uuid: 'local-uuid-1',
      config: {
        sessType: 'localshell',
        protocal: 'localshell',
        hostName: 'LocalShell',
        theme: 'dark',
        osType: 'auto',
      },
    },
    ...(extraSessions || []),
  ];
  writeStorageFile(path.join(dir, '__PT_LOCAL_STORAGE__SESSIONS'), sessions);
  return dir;
}

function runCli(args, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cliPath, ...args], {
      cwd: repoRoot,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', reject);
    child.on('close', (code, signal) => resolve({ code, signal, stdout, stderr }));
  });
}

async function startSshServer() {
  const { privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
  });
  let commands = [];
  const server = new Server({ hostKeys: [privateKey] }, (client) => {
    client.on('authentication', (ctx) => {
      if (ctx.method === 'password' && ctx.username === 'alice' && ctx.password === 'super-secret-password') {
        ctx.accept();
      } else {
        ctx.reject();
      }
    });
    client.on('ready', () => {
      client.on('session', (accept) => {
        const session = accept();
        session.on('exec', (acceptExec, rejectExec, info) => {
          commands.push(info.command);
          const stream = acceptExec();
          if (info.command === 'hang') {
            stream.write('started\n');
            return;
          }
          stream.write(`ran:${info.command}\n`);
          stream.stderr.write('warn\n');
          stream.exit(info.command === 'fail' ? 7 : 3);
          stream.end();
        });
      });
    });
    client.on('error', () => {});
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  return {
    port,
    commands,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

test('sessions list/show reads encrypted NxShell config and redacts secrets', async () => {
  const dataDir = makeFixtureDataDir();
  const list = await runCli(['sessions', 'list', '--json'], { NXSHELL_DATA_DIR: dataDir });
  assert.equal(list.code, 0, list.stderr);
  const parsed = JSON.parse(list.stdout);
  assert.equal(parsed.count, 2);
  const ssh = parsed.sessions.find((s) => s.name === 'SSH Test');
  assert.equal(ssh.path, 'Folder/SSH Test');
  assert.equal(ssh.protocol, 'ssh');
  assert.equal(ssh.target, '127.0.0.1:2222');
  assert.equal(ssh.id, 'ssh-uuid-1');
  assert.ok(!list.stdout.includes('super-secret-password'));

  const show = await runCli(['sessions', 'show', 'Folder/SSH Test'], { NXSHELL_DATA_DIR: dataDir });
  assert.equal(show.code, 0, show.stderr);
  const detail = JSON.parse(show.stdout);
  assert.equal(detail.name, 'SSH Test');
  assert.ok(!show.stdout.includes('super-secret-password'));

  const doctor = await runCli(['doctor', '--json'], { NXSHELL_DATA_DIR: dataDir });
  assert.equal(doctor.code, 0, doctor.stderr);
  const doctorJson = JSON.parse(doctor.stdout);
  assert.equal(doctorJson.sessionsCount, 2);
  assert.ok(doctorJson.sessionsFile.startsWith(dataDir));
});

test('exec runs a command on a localshell session and returns JSON result', async () => {
  const dataDir = makeFixtureDataDir();
  const res = await runCli(
    ['exec', 'LocalShell', '--json', '--', 'printf "out:$((1+2))\\n"; printf "err\\n" >&2; exit 5'],
    { NXSHELL_DATA_DIR: dataDir }
  );
  assert.equal(res.code, 5, res.stderr);
  const parsed = JSON.parse(res.stdout);
  assert.equal(parsed.exitCode, 5);
  assert.equal(parsed.stdout, 'out:3\n');
  assert.equal(parsed.stderr, 'err\n');
  assert.equal(parsed.timedOut, false);
  assert.equal(parsed.session.name, 'LocalShell');
});

test('exec times out localshell commands', async () => {
  const dataDir = makeFixtureDataDir();
  const started = Date.now();
  const res = await runCli(
    ['exec', 'LocalShell', '--json', '--timeout', '0.3', '--', 'sleep 5'],
    { NXSHELL_DATA_DIR: dataDir }
  );
  assert.equal(res.code, 124, res.stderr);
  const parsed = JSON.parse(res.stdout);
  assert.equal(parsed.timedOut, true);
  assert.ok(Date.now() - started < 4000);
});

test('exec runs commands over SSH using saved session credentials', async () => {
  const ssh = await startSshServer();
  try {
    const dataDir = makeFixtureDataDir([
      {
        name: 'Legacy SSH',
        type: 'node',
        description: 'fixture ssh',
        uuid: 'ssh-uuid-2',
        config: {
          sessType: 'ssh',
          protocal: 'ssh',
          hostName: 'Legacy SSH',
          hostAddress: '127.0.0.1',
          hostPort: String(ssh.port),
          username: 'alice',
          password: 'super-secret-password',
          authType: 'password',
          osType: 'auto',
        },
      },
    ]);

    const res = await runCli(['exec', 'Folder/SSH Test', '--json', '--', 'uptime'], {
      NXSHELL_DATA_DIR: dataDir,
    });
    // The fixture default hostPort is 2222; verify expected connection error path is JSON and non-zero.
    assert.notEqual(res.code, 0);
    const parsed = JSON.parse(res.stdout);
    assert.ok(parsed.error);

    const ok = await runCli(['exec', 'Legacy SSH', '--json', '--', 'uptime'], {
      NXSHELL_DATA_DIR: dataDir,
    });
    assert.equal(ok.code, 3, ok.stderr);
    const result = JSON.parse(ok.stdout);
    assert.equal(result.stdout, 'ran:uptime\n');
    assert.equal(result.stderr, 'warn\n');
    assert.equal(result.exitCode, 3);
    assert.equal(result.timedOut, false);
    assert.equal(result.session.name, 'Legacy SSH');

    const fail = await runCli(['exec', 'Legacy SSH', 'fail'], {
      NXSHELL_DATA_DIR: dataDir,
    });
    assert.equal(fail.code, 7);
    assert.equal(fail.stdout, 'ran:fail\n');
    assert.equal(fail.stderr, 'warn\n');
    assert.ok(ssh.commands.includes('uptime'));
  } finally {
    await ssh.close();
  }
});

test('MCP server exposes session list and run command tools over stdio', async () => {
  const dataDir = makeFixtureDataDir();
  const child = spawn(process.execPath, [cliPath, 'mcp'], {
    cwd: repoRoot,
    env: { ...process.env, NXSHELL_DATA_DIR: dataDir },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  const pending = new Map();
  rl.on('line', (line) => {
    if (!line.trim()) return;
    const msg = JSON.parse(line);
    if (msg.id !== undefined && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  });
  let nextId = 1;
  const request = (method, params) => {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`MCP timeout for ${method}`)), 10000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  };

  try {
    const init = await request('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'test', version: '1.0.0' },
    });
    assert.equal(init.result.protocolVersion, '2024-11-05');
    assert.equal(init.result.serverInfo.name, 'nxshell');
    assert.ok(init.result.capabilities.tools);

    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

    const tools = await request('tools/list', {});
    const names = tools.result.tools.map((t) => t.name);
    assert.deepEqual(names, ['nxshell_list_sessions', 'nxshell_get_session', 'nxshell_run_command']);

    const list = await request('tools/call', { name: 'nxshell_list_sessions', arguments: {} });
    assert.equal(list.result.isError, false);
    const listPayload = JSON.parse(list.result.content[0].text);
    assert.equal(listPayload.count, 2);
    assert.ok(!list.result.content[0].text.includes('super-secret-password'));

    const run = await request('tools/call', {
      name: 'nxshell_run_command',
      arguments: { session: 'LocalShell', command: 'printf mcp-ok' },
    });
    assert.equal(run.result.isError, false);
    const runPayload = JSON.parse(run.result.content[0].text);
    assert.equal(runPayload.stdout, 'mcp-ok');
    assert.equal(runPayload.exitCode, 0);

    const bad = await request('tools/call', {
      name: 'nxshell_get_session',
      arguments: { session: 'does-not-exist' },
    });
    assert.equal(bad.result.isError, true);
    assert.match(bad.result.content[0].text, /not found/i);
  } finally {
    rl.close();
    child.stdin.end();
    child.kill('SIGTERM');
    await new Promise((resolve) => child.once('close', resolve));
  }
});
