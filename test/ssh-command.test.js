const test = require('node:test');
const assert = require('node:assert');
const { parseTerminalCommand } = require('../shell/common/utils/sshCommand');

test('parses nested ssh commands from common shell prompts', () => {
  assert.deepStrictEqual(parseTerminalCommand('[user@A ~]$ ssh root@10.170.1.2'), {
    type: 'ssh',
    target: { host: '10.170.1.2', port: 22, username: 'root' }
  });
  assert.deepStrictEqual(parseTerminalCommand('user@A:~$ ssh -p 2222 deploy@B'), {
    type: 'ssh',
    target: { host: 'B', port: 2222, username: 'deploy' }
  });
  assert.deepStrictEqual(parseTerminalCommand('PS C:\\Users\\me> ssh -p 2200 -l admin B'), {
    type: 'ssh',
    target: { host: 'B', port: 2200, username: 'admin' }
  });
  assert.deepStrictEqual(parseTerminalCommand('ssh -o Port=2200 -o User=root -o StrictHostKeyChecking=no B'), {
    type: 'ssh',
    target: { host: 'B', port: 2200, username: 'root' }
  });
  assert.deepStrictEqual(parseTerminalCommand('user@A$ sudo ssh -p 2200 deploy@[::1]'), {
    type: 'ssh',
    target: { host: '::1', port: 2200, username: 'deploy' }
  });
  assert.deepStrictEqual(parseTerminalCommand('ssh host'), {
    type: 'ssh',
    target: { host: 'host', port: 22, username: null }
  });
});

test('parses exit/logout and ignores unrelated commands', () => {
  assert.deepStrictEqual(parseTerminalCommand('user@A$ exit'), { type: 'exit' });
  assert.deepStrictEqual(parseTerminalCommand('logout'), { type: 'exit' });
  assert.strictEqual(parseTerminalCommand('user@A$ echo ssh B'), null);
  assert.strictEqual(parseTerminalCommand('user@A$ ls -la'), null);
  assert.strictEqual(parseTerminalCommand('user@A$ ssh'), null);
  assert.strictEqual(parseTerminalCommand(''), null);
});
