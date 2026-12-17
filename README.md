# NxShell
### [中文介绍](https://github.com/nxshell/nxshell/blob/main/README-zh.md)

NxShell is the next-generation SSH client, it is cross platform, open source, easy to use, and more.

## Screenshots

<div align="center">
  <div style="display: flex;justify-content: space-between;">
    <img src="https://raw.githubusercontent.com/nxshell/nxshell/main/screenshots/mac.png" />
  </div>
</div>

More [screenshots](https://github.com/nxshell/nxshell/tree/main/screenshots).

## Develop on source code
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

## Features
- In progress: backoup & restore user-defined config files(such as nginx.conf,etc) of Servers.
- In progress: record commands that have been inputed to Server for security audit.
- In progress: AI-GPT that can be used to generate shell scripts to manage your Servers by inputing human languages.
- In progress: UI-interface to view Server status, such as network stream, dist usage, cpu usage, process list.

- Support SSH protocol
- Support Windows/Linux/MacOS platform
- Support language for en-US and zh-CN
- Support Sftp protocol
- Support SSH tunnel(socksv5). By default it listen on port 10080.
- Support ftp protocol
- Support session config import/export
- Support xterm theme config
- Support Serial protocol
- Support xterm logger manager
- Support VNC protocol
- Support Dark/Light theme config
- Support session FullScreen
- Support layout
- Support send command to ALL open ssh sessions
- Support Lock/UnLock ops on session
- Support shortcut ops on session
- Support SFTP online editor
- Support lrz/lsz command

## Bug report and feature requests
We collect bug reports and feature requests with GitHub [issues](https://github.com/nxshell/nxshell/issues).

For bug report, please read our [guidance](https://github.com/nxshell/nxshell/issues/192) before creating new issue.
Specifically, please search for related issues before creating a new one to avoid duplicated issues.

For feature request, please comment or vote under [issue#193](https://github.com/nxshell/nxshell/issues/193) for new or existing feature requests.
We will focus on those most up-voted feature requests.


## How to Install
 * Download from Microsoft App Store. [link](https://www.microsoft.com/store/apps/9N0NP4JJ192W)
 * Linux Download from Snapcraft. [link](https://snapcraft.io/nxshell)
 * Download from github release. [link](https://github.com/nxshell/nxshell/releases)
 * Android APP from github release(Alpha).[link](https://github.com/nxshell/nxshell-mobile/releases)
 * Android APP from Google Play.[link](https://play.google.com/store/apps/details?id=com.nxshell.nxshell)
 * Download package from our Daily build repo. [link](http://106.15.238.81:52080/)


## Future(TODO)
- Plugins
- Port to run web browser

## License
- The NxShell community binary distribution version provides basic SSH/SFTP functions for everyone to use for free, and supports the author to continue to provide useful development tools. Welcome to donate to the NxShell community to continue to grow!
- If the company/team needs to customize the function and apply it to the private software repository, please contact the author for technical support!

## Language
Current NxShell Only supports Chinese and English, If you are good at language translation, please contact us.

## Real-world Uses
Welcome to pull request [here](https://github.com/nxshell/nxshell/pulls), who use it in real team/company. We would love to have it in our list.
 
 - NxShell team


## Community
* **GitHub Issues**: bug reports, feature requests, install issues, RFCs, thoughts, etc. [OPEN](https://github.com/nxshell/nxshell/issues/new)
* **Slack**: Join our workspace to keep in touch with our core contributors and be part of our community. [JOIN HERE ](https://join.slack.com/t/nxshell/shared_invite/zt-1bty01q78-3NA1ZgTMDH1XUan27lMfyA)
* **QQ Group**: 199234440
* **Wechat**: yuniot8
* **Email**: 82828068 At qq.com

## Thanks our Contributors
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


## CLI and MCP

The NxShell installer bundles `nxshell-cli`, a command-line tool and MCP (Model Context Protocol) stdio server that reuse saved NxShell SSH / LocalShell sessions. Passwords, private keys and passphrases stored in NxShell are **never printed or logged** by the CLI.

### Install the CLI

`nxshell-cli` is installed together with the desktop app; no separate Node.js installation is required (on macOS it uses the Electron/Node runtime bundled inside the app).

#### macOS

Download and install the DMG from [GitHub Releases](https://github.com/qiangmzsx/nxshell/releases), then the CLI is available at:

```bash
/Applications/NxShell.app/Contents/Resources/app/bin/nxshell-cli --version
```

Create a symlink in `PATH` once (no need to recreate after upgrading NxShell):

```bash
sudo ln -sf /Applications/NxShell.app/Contents/Resources/app/bin/nxshell-cli /usr/local/bin/nxshell-cli
```

> The macOS build is ad-hoc signed and not notarized. If macOS blocks the first launch, allow it in System Settings → Privacy & Security, or run:
> `xattr -dr com.apple.quarantine /Applications/NxShell.app`

#### Linux / Windows

- Linux: after installing the AppImage or deb package, the CLI is at `resources/app/bin/nxshell-cli` inside the installation directory; symlink it to `/usr/local/bin/nxshell-cli` if desired.
- Windows: the CLI is at `resources\app\bin\nxshell-cli.cmd` inside the installation directory; add that directory to `PATH` to run `nxshell-cli` directly.

#### Run from source

```bash
./bin/nxshell-cli --version
# or
node cli/nxshell-cli.js --version
```

Verify the installation:

```bash
nxshell-cli --version
nxshell-cli doctor
```

> Save your SSH / LocalShell sessions in the NxShell desktop app first; the CLI reads its encrypted local session store.

### Usage

```bash
# List saved sessions (table, secrets are redacted)
nxshell-cli sessions list

# JSON output for scripts/agents
nxshell-cli sessions list --json
nxshell-cli sessions list --query bastion --protocol ssh

# Show one session (name, Folder/Name path, UUID or unique substring)
nxshell-cli sessions show "Folder/SessionName"

# Run a command on a LocalShell session
nxshell-cli exec LocalShell -- "pwd && ls -la"

# Run a command on an SSH session (everything after -- is the command string)
nxshell-cli exec "SessionName" -- "uname -a"

# Human-friendly formatted output
nxshell-cli exec "SessionName" --pretty --timeout 30 -- "df -h"

# JSON output for agents / scripts
nxshell-cli exec "SessionName" --json --timeout 30 -- "df -h"

# Jump through an interactive bastion (such as Baoleiji) to a target host
nxshell-cli exec --via "BastionSession" --target 10.0.0.10 --pretty -- "hostname; whoami"
nxshell-cli exec --via "BastionSession" --target 10.0.0.10 --json -- "uname -a"
```

Common options:

| Option | Description |
| --- | --- |
| `--session <name>` / `-s` | Session selector (or pass it as the first positional argument) |
| `--timeout <seconds>` / `-t` | Command timeout, default 60s, max 600s |
| `--max-output <size>` | Per-stream output cap (`2m`, `512k`, bytes); default 2 MiB |
| `--pretty` | Human-friendly formatted output with stdout/stderr sections |
| `--json` / `--format json` | Structured JSON result |
| `--format <raw\|pretty\|json>` | Explicit format, default `raw` |

- Exit codes pass through from the command (`124` on timeout, `1` on connection/argument errors).
- `--via` + `--target` handles menu-driven SSH bastions: the CLI logs in with the saved bastion session, selects `I` → target IP → matching host entry, waits for the target shell prompt, executes the command and captures its real exit code. Output in this PTY mode merges stdout/stderr into `stdout`; the bastion logs in to the target automatically.
- Direct `exec` on a menu-driven bastion is not supported (it has no SSH exec channel); use `--via` / `--target` instead.

### MCP server

```bash
nxshell-cli mcp
nxshell-cli mcp --verbose
```

Example MCP client configuration (adjust the path to your installation):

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

Available tools:

- `nxshell_list_sessions` — list saved sessions (redacted, filterable)
- `nxshell_get_session` — show one session's metadata
- `nxshell_run_command` — run a non-interactive command on an SSH / LocalShell session
- `nxshell_run_via_bastion` — jump through an interactive bastion menu and run a command on the target host

See [docs/cli-mcp.md](docs/cli-mcp.md) for full options, output schemas, bastion workflow and troubleshooting.

