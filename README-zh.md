# NxShell
一款跨平台的SSH新终端工具,就像当下流行的PuTTY终端一样.但NxShell随着后期功能的迭代完善,会生长出自己独有的终端工具超能力.

## 软件界面截图

<div align="center">
  <div style="display: flex;justify-content: space-between;">
    <img src="https://raw.githubusercontent.com/nxshell/nxshell/main/screenshots/mac.png" />
  </div>
</div>

欢迎访问界面截图集 [截图](https://github.com/nxshell/nxshell/tree/main/screenshots).

## 基于源代码开发新功能
> open an terminal
```
git clone https://github.com/nxshell/shell.git
cd shell
git clone https://github.com/nxshell/core.git
cd core && npm i
cd .. && npm i
npm run serve
```

> open other terminal
```
node devtools/rundev.js
```

## 功能
- 开发中: 一键备份还原服务器配置文件，比如nginx.conf
- 开发中: 记录操作命令，用于直接用鼠标点击执行和安全记录
- 开发中: 支持Windows 远程桌面
- 开发中: 通过输人内语言，生成shell 脚本，用来协助管理/配置服务器
- 开发中: 可视化界面，展示服务器状态，如网络流量，磁盘使用率/负载，cpu 负载，进程列表，以及其他机器状态

- 支持SSH/Sftp/ftp/Serial/VNC协议
- 支持linux/windows/macos多端平台
- 支持中文和英文两种语言
- 支持ssh隧道socksv5，当前开启后默认监听在localhost:10080
- 支持会话管理,导入和导出功能等
- 支持ssh rz/sz命令文件上传下载
- 支持终端主题配置
- 支持终端日志管理
- 支持分组分屏展示
- 支持全屏模式
- 支持同时发送命令到多个打开的ssh会话中
- 支持会话锁定
- 支持快捷键操作
- 支持sftp在线编辑器
- 支持lrz/lsz文件传输

## 待开发的功能(TODO)

- [ ] NxShell 2.0

## 提交Bug

欢迎提交bug到github的issue列表 [提交](https://github.com/nxshell/nxshell/issues)

## 安装NxShell
* 微软应用商店下载. [link](https://www.microsoft.com/store/apps/9N0NP4JJ192W)
* Ubuntu官方商店snap下载. [link](https://snapcraft.io/nxshell)
* Github官方release下载. [link](https://github.com/nxshell/nxshell/releases)
* 安卓Alpha应用下载.[link](https://github.com/nxshell/nxshell-mobile/releases)
* 安卓应用商店下载.[GP link](https://play.google.com/store/apps/details?id=com.nxshell.nxshell)
* 从daily build 仓库下载安装. [link](http://106.15.238.81:52080/)
> 由于DMG的Mac包没有签名, 需要右键菜单中的打开运行

## 使用说明
- NxShell社区二进制分发版本提供基础的SSH/SFTP功能供大家免费使用，支持作者继续提供好用的开发工具，欢迎捐献NxShell社区继续成长！
- 如有公司/团队需要定制功能以及应用到私有软件仓库，请联系作者提供技术支持！

## 联系我们

微信号: yuniot8

QQ群： 199234440

邮箱: 82828068 At qq.com

## 命令行工具（CLI）与 MCP

NxShell 安装包内置 `nxshell-cli`，可复用 NxShell 中已保存的 SSH / LocalShell 会话执行命令，并提供 MCP（Model Context Protocol）stdio 服务供 agent / 自动化工具调用。CLI 直接读取 NxShell 的加密会话配置，**不会输出或记录密码、私钥、passphrase**。

### 安装 CLI

CLI 随 NxShell 桌面端一起安装，无需单独安装 Node.js（macOS 使用应用内置的 Electron/Node 运行时）。

**macOS**

从 [GitHub Releases](https://github.com/qiangmzsx/nxshell/releases) 下载并安装 DMG 后，CLI 位于应用包内：

```bash
/Applications/NxShell.app/Contents/Resources/app/bin/nxshell-cli --version
```

创建全局命令软链接（只需执行一次，后续升级 NxShell 无需重建）：

```bash
sudo ln -sf /Applications/NxShell.app/Contents/Resources/app/bin/nxshell-cli /usr/local/bin/nxshell-cli
```

> macOS 安装包当前使用 ad-hoc 签名、未做 Apple 公证；首次打开如被系统拦截，请在“系统设置 → 隐私与安全性”中允许，或执行：
> `xattr -dr com.apple.quarantine /Applications/NxShell.app`

**Linux / Windows**

- Linux：安装 AppImage 或 deb 后，CLI 位于安装目录的 `resources/app/bin/nxshell-cli`，可软链接到 `/usr/local/bin/nxshell-cli`。
- Windows：CLI 位于安装目录的 `resources\app\bin\nxshell-cli.cmd`，将该目录加入 `PATH` 后即可直接使用 `nxshell-cli`。

**从源码目录运行**

```bash
./bin/nxshell-cli --version
# 或
node cli/nxshell-cli.js --version
```

验证安装：

```bash
nxshell-cli --version
nxshell-cli doctor
```

> 使用前请先在 NxShell 客户端中保存好 SSH / LocalShell 会话配置。

### 常用命令

```bash
# 查看已保存的会话（表格；不包含密码/私钥）
nxshell-cli sessions list

# JSON 输出，便于脚本/agent 解析
nxshell-cli sessions list --json
nxshell-cli sessions list --query bastion --protocol ssh

# 查看单个会话（支持名称、文件夹/名称路径、UUID、唯一子串）
nxshell-cli sessions show "文件夹/会话名"

# 在本地 shell 会话执行命令
nxshell-cli exec LocalShell -- "pwd && ls -la"

# 在 SSH 会话执行命令（-- 之后拼成命令字符串）
nxshell-cli exec "会话名称" -- "uname -a"

# 格式化输出（适合终端查看）
nxshell-cli exec "会话名称" --pretty --timeout 30 -- "df -h"

# JSON 输出（适合 agent/程序解析，换行按 JSON 规范转义）
nxshell-cli exec "会话名称" --json --timeout 30 -- "df -h"

# 通过交互式堡垒机（如 Baoleiji / 百宝箱）跳转到目标主机
nxshell-cli exec --via "堡垒机会话" --target 10.0.0.10 --pretty -- "hostname; whoami"
nxshell-cli exec --via "堡垒机会话" --target 10.0.0.10 --json -- "uname -a"
```

常用参数：

| 参数 | 说明 |
| --- | --- |
| `--session <会话>` / `-s` | 指定会话；也可以直接作为第一个位置参数传入 |
| `--timeout <秒>` / `-t` | 命令超时时间，默认 60 秒，最大 600 秒 |
| `--max-output <大小>` | stdout/stderr 各自最大采集量，支持 `2m`、`512k`，默认 2 MiB |
| `--pretty` | 人性化格式化输出（Session/Command/Result 摘要 + stdout/stderr 分区） |
| `--json` / `--format json` | 输出单个结构化 JSON 对象 |
| `--format <raw\|pretty\|json>` | 显式选择输出格式，默认 `raw`（原样透传） |

- 退出码默认透传命令退出码；超时返回 `124`；连接或参数错误返回 `1`。
- `--via` + `--target` 适用于登录后显示主机选择菜单的堡垒机：CLI 会自动选择 `I` → 输入目标 IP → 选中对应条目 → 进入目标 shell 后执行命令并捕获退出码。该模式基于 PTY，stdout/stderr 会合并到 `stdout` 返回；目标由堡垒机自动登录，无需目标机密码。
- 菜单型堡垒机通常不支持 SSH exec 通道，请使用 `--via` / `--target`，不要直接 `exec "堡垒机会话" -- "..."`。

### MCP 服务

```bash
nxshell-cli mcp
# 需要排查时把日志写到 stderr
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

- `nxshell_list_sessions`：列出已保存会话（脱敏，可过滤）
- `nxshell_get_session`：查看单个会话元数据
- `nxshell_run_command`：在 SSH / LocalShell 会话上执行非交互命令
- `nxshell_run_via_bastion`：经交互式堡垒机跳转到目标主机执行命令

更多参数、输出契约、堡垒机流程与排错见 [docs/cli-mcp.md](docs/cli-mcp.md)。

## 支持NxShell
当前NxShell仅支持中文和英语两种语言，如果您有其它语言优势，欢迎加入我们一起翻译更多的语言包(日语、德语、法语、英语等)

## 用户案例
欢迎提交用户案例到这里 [here](https://github.com/nxshell/nxshell/pulls), 不论是团队或公司.
 - NxShell team
 - ...

## 感谢贡献者
<a href="https://github.com/nxshell/shell/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=nxshell/shell" />
</a>

<!--
**nxshell/nxshell** is a ✨ _special_ ✨ repository because its `README.md` (this file) appears on your GitHub profile.

Here are some ideas to get you started:

- 🔭 I’m currently working on ...
- 🌱 I’m currently learning ...
- 👯 I’m looking to collaborate on ...
- 🤔 I’m looking for help with ...
- 💬 Ask me about ...
- 📫 How to reach me: ...
- 😄 Pronouns: ...
- ⚡ Fun fact: ...
-->

