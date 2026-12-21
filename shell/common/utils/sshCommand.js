/**
 * Parse shell commands typed in the terminal so the UI can follow nested ssh
 * sessions (for example `ssh user@host`, `ssh -p 2222 host`).
 */

const SSH_OPTIONS_WITH_ARG = new Set([
    'B', 'b', 'c', 'D', 'E', 'e', 'F', 'I', 'i', 'J', 'L', 'l', 'm',
    'O', 'o', 'p', 'Q', 'R', 'S', 'W', 'w'
]);

function splitArgs(input) {
    const args = [];
    let current = '';
    let quote = null;
    let escaped = false;
    let hasToken = false;

    for (let i = 0; i < input.length; i++) {
        const ch = input[i];
        if (escaped) {
            current += ch;
            escaped = false;
            hasToken = true;
            continue;
        }
        if (ch === '\\' && quote !== "'") {
            escaped = true;
            continue;
        }
        if (quote) {
            if (ch === quote) {
                quote = null;
            } else {
                current += ch;
            }
            hasToken = true;
            continue;
        }
        if (ch === "'" || ch === '"') {
            quote = ch;
            hasToken = true;
            continue;
        }
        if (/\s/.test(ch)) {
            if (hasToken) {
                args.push(current);
                current = '';
                hasToken = false;
            }
            continue;
        }
        current += ch;
        hasToken = true;
    }
    if (hasToken) {
        args.push(current);
    }
    return args;
}

function stripPrompt(line) {
    // Prompts commonly end with one of these characters. `.*` is greedy so
    // the last prompt marker before the command is used.
    const cmdMatch = line.match(
        /(?:^|.*[$#%>❯➜λ»]\s*)((?:sudo\s+)?(?:(?:\S*[\\/])?ssh(?:\.exe)?|exit|logout)(?:\s[\s\S]*)?)$/
    );
    return cmdMatch ? cmdMatch[1].replace(/^sudo\s+/i, '').trim() : '';
}

function parseHostToken(hostToken) {
    let username = null;
    let hostPart = hostToken;

    if (/^ssh:\/\//i.test(hostToken)) {
        try {
            const url = new URL(hostToken);
            if (url.username) {
                username = decodeURIComponent(url.username);
            }
            return {
                username,
                host: url.hostname.replace(/^\[|\]$/g, ''),
                port: url.port ? parseInt(url.port, 10) : null
            };
        } catch (e) {
            return null;
        }
    }

    const atIndex = hostPart.lastIndexOf('@');
    if (atIndex >= 0) {
        username = hostPart.slice(0, atIndex);
        hostPart = hostPart.slice(atIndex + 1);
    }

    let port = null;
    const bracketMatch = hostPart.match(/^\[([^\]]+)\](?::(\d+))?$/);
    if (bracketMatch) {
        hostPart = bracketMatch[1];
        if (bracketMatch[2]) {
            port = parseInt(bracketMatch[2], 10);
        }
    } else {
        const hostPortMatch = hostPart.match(/^([^:]+):(\d+)$/);
        if (hostPortMatch) {
            hostPart = hostPortMatch[1];
            port = parseInt(hostPortMatch[2], 10);
        }
    }

    return {
        username,
        host: hostPart,
        port
    };
}

function parseSshArgs(argString) {
    const args = splitArgs(argString || '');
    let username = null;
    let port = null;
    let hostToken = null;
    let endOfOptions = false;

    const applyOption = (option) => {
        if (!option) {
            return;
        }
        const idx = option.indexOf('=');
        if (idx < 0) {
            return;
        }
        const key = option.slice(0, idx).trim().toLowerCase();
        const value = option.slice(idx + 1).trim();
        if (key === 'port' && /^\d+$/.test(value)) {
            port = parseInt(value, 10);
        } else if (key === 'user' && value) {
            username = value;
        }
    };

    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (!endOfOptions && arg === '--') {
            endOfOptions = true;
            continue;
        }
        if (!endOfOptions && arg.startsWith('-') && arg !== '-') {
            if (arg === '-p' || arg === '-l' || arg === '-o') {
                const value = args[++i];
                if (arg === '-p' && value) {
                    port = parseInt(value, 10);
                } else if (arg === '-l' && value) {
                    username = value;
                } else if (arg === '-o') {
                    applyOption(value);
                }
                continue;
            }
            if (arg.startsWith('-p') && arg.length > 2) {
                port = parseInt(arg.slice(2), 10);
                continue;
            }
            if (arg.startsWith('-l') && arg.length > 2) {
                username = arg.slice(2);
                continue;
            }
            if (arg.startsWith('-o') && arg.length > 2) {
                applyOption(arg.slice(2));
                continue;
            }
            if (arg.startsWith('--')) {
                continue;
            }
            if (arg.length > 2) {
                const last = arg[arg.length - 1];
                if (SSH_OPTIONS_WITH_ARG.has(last)) {
                    const value = args[++i];
                    if (last === 'p' && value) {
                        port = parseInt(value, 10);
                    } else if (last === 'l' && value) {
                        username = value;
                    } else if (last === 'o') {
                        applyOption(value);
                    }
                }
                continue;
            }
            const opt = arg.slice(1);
            if (SSH_OPTIONS_WITH_ARG.has(opt)) {
                const value = args[++i];
                if (opt === 'p' && value) {
                    port = parseInt(value, 10);
                } else if (opt === 'l' && value) {
                    username = value;
                } else if (opt === 'o') {
                    applyOption(value);
                }
            }
            continue;
        }
        hostToken = arg;
        break;
    }

    if (!hostToken) {
        return null;
    }
    const parsedHost = parseHostToken(hostToken);
    if (!parsedHost || !parsedHost.host) {
        return null;
    }
    const finalPort = parsedHost.port || port || 22;
    if (!Number.isInteger(finalPort) || finalPort <= 0 || finalPort > 65535) {
        return null;
    }
    return {
        host: parsedHost.host,
        port: finalPort,
        username: parsedHost.username || username || null
    };
}

/**
 * Parse a terminal input line (with or without a shell prompt).
 * @param {String} line
 * @returns {null|{type: 'ssh', target: {host: String, port: Number, username: String|null}}|{type: 'exit'}}
 */
function parseTerminalCommand(line) {
    if (typeof line !== 'string') {
        return null;
    }
    const command = stripPrompt(line.replace(/[\r\n]+$/g, '').trim());
    if (!command) {
        return null;
    }
    const sshMatch = command.match(/^(?:\S*[\\/])?ssh(?:\.exe)?(?:\s+([\s\S]*))?$/i);
    if (sshMatch) {
        const target = parseSshArgs(sshMatch[1] || '');
        return target ? { type: 'ssh', target } : null;
    }
    if (/^(?:exit|logout)(?:\s[\s\S]*)?$/i.test(command)) {
        return { type: 'exit' };
    }
    return null;
}

module.exports = {
    parseTerminalCommand,
    splitArgs,
    parseSshArgs
};
