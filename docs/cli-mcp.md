# NxShell CLI 与 MCP

NxShell 现在自带命令行工具 `nxshell-cli`，并提供 MCP（Model Context Protocol）stdio 服务，方便 agent/自动化工具复用 NxShell 中已经保存的会话配置执行命令。

> CLI 和 MCP 只读取已保存的会话配置，不会输出或记录密码、私钥、passphrase。

## 安装后的路径

安装 DMG 后，CLI 启动脚本位于：

```bash
/Applications/NxShell.app/Contents/Resources/app/bin/nxshell-cli
```

可以直接使用，也可以创建软链接：

```bash
sudo ln -sf /Applications/NxShell.app/Contents/Resources/app/bin/nxshell-cli /usr/local/bin/nxshell-cli
```

开发目录中也可以直接运行：

```bash
./bin/nxshell-cli --help
# 或
node cli/nxshell-cli.js --help
```

## CLI 使用

### 查看已保存的会话

```bash
nxshell-cli sessions list
nxshell-cli sessions list --json
nxshell-cli sessions list --query bastion --protocol ssh

nxshell-cli sessions show "罗辑思维堡垒机"
nxshell-cli sessions show "Folder/会话名" --json
```

会话可以用以下任意一种方式指定：

- 会话名称
- `文件夹/会话名` 路径
- 会话 UUID
- 唯一子串

MCP/CLI 不会返回密码、私钥和 passphrase。

### 在会话上执行命令

支持 `ssh` 和 `localshell` 两类会话，其他协议（sftp/ftp/vnc/serial/telnet）会被明确提示不支持。

```bash
nxshell-cli exec "罗辑思维堡垒机" -- "uname -a"
nxshell-cli exec --session LocalShell -- "pwd && ls"
nxshell-cli exec "罗辑思维堡垒机" --json --timeout 30 -- "df -h"
```

参数：

- `--timeout <seconds>`：命令超时时间，默认 60 秒，最大 600 秒
- `--max-output <size>`：stdout/stderr 各自的最大采集量，支持 `2m`、`512k` 等写法
- `--pretty`：输出适合人看的格式化结果（带 Session/Command/Result 摘要和分隔的 stdout/stderr 区块）
- `--format <raw|pretty|json>`：选择输出格式，默认 `raw`（原样透传命令输出）
- `--json`：输出结构化 JSON 结果（等价于 `--format json`；JSON 字符串中的换行会按标准转义为 `\n`）：

```json
{
  "session": { "id": "...", "name": "...", "path": "...", "protocol": "ssh" },
  "command": "uname -a",
  "stdout": "...",
  "stderr": "...",
  "exitCode": 0,
  "signal": null,
  "timedOut": false,
  "truncated": false,
  "durationMs": 123
}
```

退出码默认透传远端命令的退出码；超时返回 `124`；连接/参数错误返回 `1`。

示例：

```bash
# 原样输出（适合管道/脚本）
nxshell-cli exec LocalShell -- "pwd && ls"

# 格式化输出（适合终端查看）
nxshell-cli exec --via "Luojilab" --target 10.170.128.112 --pretty -- "hostname; whoami; cd /export/servers/ ; ll"

# 结构化 JSON（适合 agent/程序解析）
nxshell-cli exec --via "Luojilab" --target 10.170.128.112 --json -- "hostname; whoami; cd /export/servers/ ; ll"
```

`--pretty` 输出示例：

```
Session : 罗辑思维/Luojilab -> 10.170.128.112
Mode    : via bastion (agw.luojilab.com)
Command : hostname; whoami; cd /export/servers/ ; ll
Result  : exit 0  [390 ms]

----- stdout -----
iv-yem10r4utc4c5qv1g1kz
admin
total 4
drwxr-xr-x 7 root root  307 Dec 14 11:32 lobe-chat-db
...
```

### 诊断

```bash
nxshell-cli doctor
nxshell-cli doctor --json
```


### 通过交互式堡垒机跳转（Baoleiji 等）

对于通过交互式菜单选择目标主机的 SSH 堡垒机（例如 Baoleiji 网关，登录后显示 `Please select an IP Address` / `Input:`），可以直接使用 `--via` + `--target`：

```bash
nxshell-cli exec --via "Luojilab" --target 10.170.128.112 -- "hostname; whoami"
nxshell-cli exec --via "Luojilab" --target 10.170.128.112 --json --timeout 30 -- "df -h"
```

执行流程：

1. 使用已保存的堡垒机会话登录并打开交互式 PTY shell。
2. 自动在菜单中选择 `I`（IP Address），输入目标 IP/主机名。
3. 在匹配到的目标条目中选中对应编号，等待目标 shell 提示符。
4. 关闭回显后执行命令，通过随机标记捕获真实输出和退出码。

说明：

- 目标主机由堡垒机自动使用其配置的账号登录（例如 `admin`），CLI 不需要目标主机密码或私钥。
- 通过堡垒机执行时 stdout/stderr 由 PTY 合并，统一放在 `stdout` 返回，`stderr` 为空。
- 目标 IP/主机名必须在堡垒机菜单中出现，否则返回错误。
- 堡垒机会话本身仍需支持普通 SSH 密码或密钥登录（`keyboard-interactive` 交互认证暂不支持）。

## MCP 服务

启动 stdio MCP 服务：

```bash
nxshell-cli mcp
# 需要排查时可加 --verbose，日志只会写到 stderr
nxshell-cli mcp --verbose
```

MCP 客户端配置示例（路径按实际安装位置调整）：

```json
{
  "mcpServers": {
    "nxshell": {
      "command": "/Applications/NxShell.app/Contents/Resources/app/bin/nxshell-cli",
      "args": ["mcp"]
    }
  }
}
```

提供的 MCP tools：

| Tool | 说明 |
| --- | --- |
| `nxshell_list_sessions` | 列出已保存会话，可按 `query` / `protocol` 过滤；不包含密钥 |
| `nxshell_get_session` | 查看单个会话的脱敏元数据 |
| `nxshell_run_command` | 在指定 SSH 或 localshell 会话上执行非交互命令，返回 stdout、stderr、exitCode |
| `nxshell_run_via_bastion` | 登录交互式堡垒机会话（如 Baoleiji），选择目标 IP 后在目标主机上执行命令 |

`nxshell_run_command` 参数：

```json
{
  "session": "罗辑思维堡垒机",
  "command": "uname -a",
  "timeoutSeconds": 60,
  "maxOutputBytes": 2097152
}
```

`nxshell_run_via_bastion` 参数：

```json
{
  "bastion": "Luojilab",
  "target": "10.170.128.112",
  "command": "hostname; whoami",
  "timeoutSeconds": 60
}
```

适合 agent 的执行建议：

- 使用非交互命令，例如 `apt-get install -y ...`、`</dev/null`、`--non-interactive`。
- 需要切换目录时使用 `cd /path && command`，因为每次调用是独立执行。
- 密码认证和私钥认证（`authType: "cert"` + `cert`/`passphrase`）已支持；`keyboard-interactive` 和 `socksv5` 代理暂不支持 CLI/MCP。交互式菜单型堡垒机使用 `--via`/`--target`（或 MCP `nxshell_run_via_bastion`）即可跳转。

## 环境变量

| 变量 | 说明 |
| --- | --- |
| `NXSHELL_DATA_DIR` | 临时覆盖 NxShell 数据目录，主要用于测试 |
| `NXSHELL_CLI_DEBUG=1` | 在 stderr 输出 MCP 调试日志 |
| `NXSHELL_ELECTRON` | 指定 Electron 可执行文件，供 CLI 启动脚本使用 |

## 开发与测试

```bash
npm install
npm run install:shell
npm run test:cli
npm run build
```

测试使用临时加密配置和临时本地 SSH server，不会读取或修改真实会话配置。
