import path from 'node:path';

export const STATIONS = [
  'model',
  'you',
  'files',
  'shell',
  'network',
  'browser',
  'agents',
  'skills',
  'memory',
  'mcp',
];

const MEMORY_BASENAMES = new Set([
  'GEMINI.md',
  'AGENTS.md',
  'CLAUDE.md',
  'MEMORY.md',
]);

const FILE_TOOLS = new Set([
  'read_file',
  'write_file',
  'edit_file',
  'view_file',
  'replace_file_content',
  'multi_replace_file_content',
  'find_by_name',
  'grep_search',
  'list_dir',
  'codegraph_explore',
]);

const YOU_TOOLS = new Set([
  'ask_question',
  'update_steps',
  'update_focus',
  'exit_plan_mode',
  'enter_plan_mode',
]);

const AGENT_TOOLS = new Set([
  'define_subagent',
  'manage_subagents',
  'send_message',
  'run_workflow',
  'swarm',
  'schedule',
]);

const SKILL_TOOLS = new Set([
  'search_marketplace',
  'list_plugin_accounts',
]);

const MCP_TOOLS = new Set([
  'call_mcp_tool',
  'list_resources',
  'read_resource',
]);

const NETWORK_CMDS = new Set([
  'curl',
  'wget',
  'ssh',
  'scp',
  'rsync',
  'gh',
  'nc',
  'netcat',
  'telnet',
  'ftp',
  'sftp',
  'dig',
  'nslookup',
  'ping',
  'npx',
  'bunx',
  'uvx',
  'brew',
]);

const FILE_CMDS = new Set([
  'cat',
  'ls',
  'head',
  'tail',
  'grep',
  'egrep',
  'fgrep',
  'rg',
  'fd',
  'find',
  'sed',
  'awk',
  'mv',
  'cp',
  'rm',
  'mkdir',
  'rmdir',
  'touch',
  'wc',
  'diff',
  'stat',
  'tree',
  'chmod',
  'chown',
  'ln',
  'readlink',
  'realpath',
  'file',
  'cut',
  'sort',
  'uniq',
  'tr',
  'tee',
]);

const GIT_NETWORK_SUBCMDS = new Set([
  'push',
  'pull',
  'fetch',
  'clone',
  'ls-remote',
]);

const PKG_MANAGERS = new Set(['npm', 'pnpm', 'yarn', 'bun']);
const PKG_NETWORK_SUBCMDS = new Set([
  'install',
  'i',
  'ci',
  'add',
  'update',
  'publish',
  'up',
]);

const DOCKER_NETWORK_SUBCMDS = new Set(['pull', 'push', 'login']);

const WRAPPER_CMDS = new Set([
  'sudo',
  'env',
  'timeout',
  'nohup',
  'xargs',
  'command',
  'time',
  'nice',
]);

const SHELL_CMDS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh']);

const MAX_CMD_LEN = 8000;
const MAX_TARGET_LEN = 48;
const MAX_ERROR_LEN = 120;

/**
 * Redact credentials/tokens/home dirs from error strings while keeping the diagnostic reason readable.
 */
export function sanitizeError(raw) {
  if (raw === null || raw === undefined) return '';
  let text = typeof raw === 'string' ? raw : String(raw);
  text = text.replace(/[\r\n\t\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return '';

  // Redact common secret forms
  text = text
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, '$1 ***')
    .replace(/\b(sk-[A-Za-z0-9_-]{8,}|gh[pousr]_[A-Za-z0-9_]{8,}|AIza[A-Za-z0-9_-]{12,})/g, '***')
    .replace(/\b(token|secret|password|passwd|api_?key|authorization)=([^&\s"']+)/gi, '$1=***')
    .replace(/([a-zA-Z0-9+.-]+:\/\/)[^\s"'@]+:[^\s"'@]+@([a-zA-Z0-9.-]+)/g, '$1***@$2')
    .replace(/[^\s"'@/:]+:[^\s"'@]+@([a-zA-Z0-9.-]+)/g, '***@$1')
    .replace(/\/(?:Users|home)\/[^/\s"']+\//g, '~/');

  if (text.length > MAX_ERROR_LEN) {
    text = text.slice(0, MAX_ERROR_LEN - 1).trimEnd() + '…';
  }
  return text;
}

/**
 * Redact secrets/home dirs and strip ANSI escapes from command output.
 * Keeps the last `maxLines` non-empty trimmed lines up to `maxChars`.
 */
export function sanitizeOutput(raw, maxLines = 5, maxChars = 420) {
  if (raw === null || raw === undefined) return '';
  let text = typeof raw === 'string' ? raw : String(raw);
  // Strip ANSI escape codes & carriage returns
  text = text.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\r/g, '');
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return '';

  const tail = lines.slice(-maxLines).map((line) =>
    line
      .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, '$1 ***')
      .replace(/\b(sk-[A-Za-z0-9_-]{8,}|gh[pousr]_[A-Za-z0-9_]{8,}|AIza[A-Za-z0-9_-]{12,})/g, '***')
      .replace(/\b(token|secret|password|passwd|api_?key|authorization)=([^&\s"']+)/gi, '$1=***')
      .replace(/([a-zA-Z0-9+.-]+:\/\/)[^\s"'@]+:[^\s"'@]+@([a-zA-Z0-9.-]+)/g, '$1***@$2')
      .replace(/[^\s"'@/:]+:[^\s"'@]+@([a-zA-Z0-9.-]+)/g, '***@$1')
      .replace(/\/(?:Users|home)\/[^/\s"']+\//g, '~/')
  );

  let joined = tail.join('\n');
  if (joined.length > maxChars) {
    joined = '…' + joined.slice(-(maxChars - 1)).trimStart();
  }
  return joined;
}

/**
 * Keep only safe identifier/label characters and cap length.
 * Never returns newlines, control characters, quotes, or credentials.
 */
export function sanitizeLabel(raw, fallback = '') {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw
    .replace(/[\r\n\t\x00-\x1f\x7f]+/g, ' ')
    .trim()
    .slice(0, MAX_TARGET_LEN * 2);
  if (!cleaned) return fallback;
  // Strip obvious token/secret patterns if ever passed accidentally
  if (
    /^(?:bearer|basic)\s+/i.test(cleaned) ||
    /(?:token|secret|password|apikey|api_key)=/i.test(cleaned)
  ) {
    return fallback;
  }
  const safe = cleaned
    .replace(/[^a-zA-Z0-9а-яА-ЯёЁ._:@/+ -]/g, '')
    .trim()
    .slice(0, MAX_TARGET_LEN);
  return safe || fallback;
}

/**
 * Extract hostname only from a URL string, safely stripping userinfo, path, query, fragment.
 */
export function extractHostname(rawUrl) {
  if (typeof rawUrl !== 'string') return 'web';
  const trimmed = rawUrl.trim();
  if (!trimmed) return 'web';

  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed);
  if (hasScheme) {
    // Only trust `new URL()` directly when there is no `@` before the first delimiter,
    // or when the userinfo has no unencoded `/`, `?`, `#`.
    const afterScheme = trimmed.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, '');
    const lastAt = afterScheme.lastIndexOf('@');
    if (lastAt === -1) {
      try {
        const parsed = new URL(trimmed);
        const host = (parsed.hostname || '').replace(/^\[|\]$/g, '');
        if (host) return sanitizeLabel(host, 'web');
      } catch {
        // fall through
      }
    } else {
      const candidate = afterScheme.slice(lastAt + 1);
      if (/^[a-zA-Z0-9.-]+(:\d+)?([/?#]|$)/.test(candidate)) {
        const hostPort = candidate.split(/[/?#]/, 1)[0] || '';
        const host = hostPort.split(':')[0];
        if (host && (host.includes('.') || host === 'localhost')) {
          return sanitizeLabel(host, 'web');
        }
      }
      // Ambiguous or malformed userinfo with `@` — fail closed to 'web'
      return 'web';
    }
  }

  // Fallback for bare hosts or malformed URLs with userinfo (including unencoded `/`, `?`, `#` in passwords)
  const withoutScheme = trimmed.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, '');
  const lastAt = withoutScheme.lastIndexOf('@');
  if (lastAt !== -1) {
    const candidate = withoutScheme.slice(lastAt + 1);
    if (/^[a-zA-Z0-9.-]+(:\d+)?([/?#]|$)/.test(candidate)) {
      const hostPort = candidate.split(/[/?#]/, 1)[0] || '';
      const host = hostPort.split(':')[0];
      return sanitizeLabel(host, 'web');
    }
    return 'web';
  }

  const authority = withoutScheme.split(/[/?#]/, 1)[0] || '';
  if (authority.includes(':')) {
    const left = authority.split(':')[0];
    // Ambiguous `user:1234` vs `host:port`: only accept if left looks like a real hostname
    if (!left || (!left.includes('.') && left !== 'localhost')) {
      return 'web';
    }
    return sanitizeLabel(left, 'web');
  }
  return sanitizeLabel(authority, 'web');
}

/**
 * Extract sanitized basename from a filesystem path.
 */
function extractBasename(rawPath) {
  if (typeof rawPath !== 'string' || !rawPath.trim()) return 'file';
  const normalized = rawPath.replace(/\\/g, '/').replace(/\/+$/, '');
  const base = path.posix.basename(normalized);
  return sanitizeLabel(base, 'file');
}

/**
 * Simple shell tokenizer supporting single quotes, double quotes, and backslash escapes.
 * Inspects at most MAX_CMD_LEN chars.
 */
function tokenizeShell(input) {
  const tokens = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;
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
    if (ch === '\\' && !inSingle) {
      escaped = true;
      hasToken = true;
      continue;
    }
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      hasToken = true;
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      hasToken = true;
      continue;
    }
    if (!inSingle && !inDouble) {
      if (/\s/.test(ch)) {
        if (hasToken) {
          tokens.push(current);
          current = '';
          hasToken = false;
        }
        continue;
      }
      if (ch === '|' || ch === ';' || ch === '&' || ch === '(' || ch === ')') {
        if (hasToken) {
          tokens.push(current);
          current = '';
          hasToken = false;
        }
        if (ch === '|' && input[i + 1] === '|') {
          tokens.push('||');
          i++;
        } else if (ch === '&' && input[i + 1] === '&') {
          tokens.push('&&');
          i++;
        } else {
          tokens.push(ch);
        }
        continue;
      }
    }
    current += ch;
    hasToken = true;
  }
  if (hasToken) tokens.push(current);
  return tokens;
}

function cmdBasename(token) {
  if (!token) return '';
  const stripped = token.replace(/^[()]+|[()]+$/g, '');
  const norm = stripped.replace(/\\/g, '/');
  const base = norm.split('/').pop() || '';
  return base.toLowerCase().replace(/\.exe$/, '');
}

function isEnvAssignment(token) {
  return /^[A-Za-z_][A-Za-z0-9_]*=/.test(token);
}

/**
 * Unwrap wrapper commands (sudo, env, timeout, nohup, xargs, command, time, nice)
 * and simple `sh -c "..."` / `bash -c "..."` invocations to find the actual binary
 * and its first positional subcommand (for git/npm/docker/pip classification).
 */
function unwrapSegment(tokens, depth = 0) {
  if (depth > 4) return { cmd: '', sub: '' };
  let i = 0;

  while (i < tokens.length) {
    const t = tokens[i];
    if (!t) {
      i++;
      continue;
    }
    if (isEnvAssignment(t)) {
      i++;
      continue;
    }

    const base = cmdBasename(t);

    if (WRAPPER_CMDS.has(base)) {
      i++;
      // Skip flags and known flag arguments for wrappers
      while (i < tokens.length) {
        const arg = tokens[i];
        if (arg === '--') {
          i++;
          break;
        }
        if (base === 'env' && isEnvAssignment(arg)) {
          i++;
          continue;
        }
        if (base === 'timeout' && /^\d+(\.\d+)?[smhd]?$/.test(arg)) {
          i++;
          break;
        }
        if (arg.startsWith('-')) {
          i++;
          // Options that take a value
          if (
            (base === 'sudo' && /^-(u|g|C|D|R|T|h|p)$/.test(arg)) ||
            (base === 'env' && /^-(u|C|S)$/.test(arg)) ||
            (base === 'timeout' && /^-(s|k)$/.test(arg)) ||
            (base === 'nice' && arg === '-n') ||
            (base === 'xargs' && /^-(I|n|L|P|d|E|s|a)$/.test(arg))
          ) {
            i++;
          }
          continue;
        }
        break;
      }
      continue;
    }

    if (SHELL_CMDS.has(base)) {
      // Look for -c / -lc etc.
      let j = i + 1;
      while (j < tokens.length && tokens[j].startsWith('-')) {
        if (/^-[a-zA-Z]*c[a-zA-Z]*$/.test(tokens[j]) && j + 1 < tokens.length) {
          const inner = tokens[j + 1];
          const innerSeg = splitFirstSegment(tokenizeShell(inner));
          return unwrapSegment(innerSeg, depth + 1);
        }
        j++;
      }
    }

    // Found the command; find first non-flag positional argument as potential subcommand
    let sub = '';
    for (let k = i + 1; k < tokens.length; k++) {
      const arg = tokens[k];
      if (arg === '--') continue;
      if (arg.startsWith('-')) {
        // Skip option value for git -C <dir> / -c <k=v>
        if (base === 'git' && (arg === '-C' || arg === '-c')) {
          k++;
        }
        continue;
      }
      sub = arg.toLowerCase();
      break;
    }

    return { cmd: base, sub };
  }

  return { cmd: '', sub: '' };
}

function splitFirstSegment(tokens) {
  const seg = [];
  for (const t of tokens) {
    if (t === ';' || t === '|' || t === '||' || t === '&&' || t === '&' || t === '(' || t === ')') {
      if (seg.length > 0) break;
      continue;
    }
    seg.push(t);
  }
  return seg;
}

function splitSegments(tokens) {
  const segments = [];
  let cur = [];
  for (const t of tokens) {
    if (t === ';' || t === '|' || t === '||' || t === '&&' || t === '&' || t === '(' || t === ')') {
      if (cur.length > 0) {
        segments.push(cur);
        cur = [];
      }
      continue;
    }
    cur.push(t);
  }
  if (cur.length > 0) segments.push(cur);
  return segments;
}

/**
 * Classify a shell command line into { station, target }.
 * Never returns arguments, flags, URLs, tokens, or paths.
 */
export function classifyShellCommand(cmdLine) {
  if (typeof cmdLine !== 'string' || !cmdLine.trim()) {
    return { station: 'shell', target: 'shell' };
  }

  const truncated = cmdLine.length > MAX_CMD_LEN;
  const slice = cmdLine.slice(0, MAX_CMD_LEN);
  const tokens = tokenizeShell(slice);
  const segments = splitSegments(tokens);

  if (segments.length === 0) {
    return { station: 'shell', target: 'shell' };
  }

  let primary = null;
  let allFileOnly = !truncated;
  let networkHit = null;

  for (const seg of segments) {
    const { cmd, sub } = unwrapSegment(seg);
    if (!cmd) continue;
    const safeCmd = sanitizeLabel(cmd, 'shell');

    // Check network
    let isNet = false;
    let netTarget = safeCmd;
    if (NETWORK_CMDS.has(cmd)) {
      isNet = true;
    } else if (cmd === 'git' && GIT_NETWORK_SUBCMDS.has(sub)) {
      isNet = true;
      netTarget = `git ${sanitizeLabel(sub, '')}`.trim();
    } else if (PKG_MANAGERS.has(cmd) && PKG_NETWORK_SUBCMDS.has(sub)) {
      isNet = true;
      netTarget = `${safeCmd} ${sanitizeLabel(sub, '')}`.trim();
    } else if ((cmd === 'pip' || cmd === 'pip3') && sub === 'install') {
      isNet = true;
      netTarget = `${safeCmd} install`;
    } else if (cmd === 'docker' && DOCKER_NETWORK_SUBCMDS.has(sub)) {
      isNet = true;
      netTarget = `docker ${sanitizeLabel(sub, '')}`.trim();
    }

    if (isNet && !networkHit) {
      networkHit = { station: 'network', target: netTarget };
    }

    if (!FILE_CMDS.has(cmd)) {
      allFileOnly = false;
    }

    if (!primary) {
      if (cmd === 'git' && sub && /^[a-z][a-z0-9-]{0,20}$/.test(sub)) {
        primary = { cmd, target: `git ${sub}` };
      } else if (PKG_MANAGERS.has(cmd) && sub && /^[a-z][a-z0-9:-]{0,20}$/.test(sub)) {
        primary = { cmd, target: `${safeCmd} ${sub}` };
      } else if ((cmd === 'pip' || cmd === 'pip3') && sub && /^[a-z][a-z0-9-]{0,20}$/.test(sub)) {
        primary = { cmd, target: `${safeCmd} ${sub}` };
      } else if (cmd === 'docker' && sub && /^[a-z][a-z0-9-]{0,20}$/.test(sub)) {
        primary = { cmd, target: `docker ${sub}` };
      } else {
        primary = { cmd, target: safeCmd };
      }
    }
  }

  if (networkHit) {
    return networkHit;
  }

  if (!primary) {
    return { station: 'shell', target: 'shell' };
  }

  if (allFileOnly && FILE_CMDS.has(primary.cmd)) {
    return { station: 'files', target: primary.target };
  }

  return { station: 'shell', target: primary.target };
}

function classifyPathTarget(rawPath) {
  if (typeof rawPath !== 'string' || !rawPath.trim()) {
    return { station: 'files', target: 'file' };
  }
  const norm = rawPath.replace(/\\/g, '/');
  const base = path.posix.basename(norm.replace(/\/+$/, ''));

  if (norm.endsWith('/SKILL.md') || base === 'SKILL.md') {
    const parent = path.posix.basename(path.posix.dirname(norm));
    return {
      station: 'skills',
      target: sanitizeLabel(parent, 'skill'),
    };
  }

  if (norm.includes('/.gemini/antigravity/brain/') || MEMORY_BASENAMES.has(base)) {
    return {
      station: 'memory',
      target: sanitizeLabel(base, 'memory'),
    };
  }

  return {
    station: 'files',
    target: sanitizeLabel(base, 'file'),
  };
}

function verbForFileTool(toolName) {
  switch (toolName) {
    case 'read_file':
    case 'view_file':
      return 'read';
    case 'write_file':
      return 'write';
    case 'edit_file':
    case 'replace_file_content':
    case 'multi_replace_file_content':
      return 'edit';
    case 'find_by_name':
    case 'grep_search':
    case 'list_dir':
      return 'find';
    case 'codegraph_explore':
      return 'graph';
    default:
      return 'file';
  }
}

function classifyTool(toolNameRaw, args) {
  const toolName = typeof toolNameRaw === 'string' ? toolNameRaw.trim() : '';
  const safeTool = sanitizeLabel(toolName, 'tool');
  const a = args && typeof args === 'object' ? args : {};

  if (!toolName) {
    return { station: 'shell', target: 'tool', verb: 'run', toolName: '' };
  }

  if (YOU_TOOLS.has(toolName)) {
    const verb =
      toolName === 'exit_plan_mode' || toolName === 'enter_plan_mode'
        ? 'plan'
        : toolName === 'ask_question'
        ? 'ask'
        : 'step';
    return { station: 'you', target: safeTool, verb, toolName };
  }

  if (FILE_TOOLS.has(toolName)) {
    const baseVerb = verbForFileTool(toolName);
    const rawPath =
      a.Path ??
      a.TargetFile ??
      a.AbsolutePath ??
      a.SearchPath ??
      a.SearchDirectory ??
      a.DirectoryPath ??
      a.path ??
      a.file ??
      '';
    if (rawPath && typeof rawPath === 'string') {
      const res = classifyPathTarget(rawPath);
      const verb = res.station === 'skills' ? 'skill' : baseVerb;
      return { station: res.station, target: res.target, verb, toolName };
    }
    return { station: 'files', target: safeTool, verb: baseVerb, toolName };
  }

  if (toolName === 'run_command') {
    const cmdLine = a.CommandLine ?? a.command ?? '';
    const res = classifyShellCommand(cmdLine);
    const verb = res.station === 'network' ? 'net' : res.station === 'files' ? 'file' : 'run';
    return { station: res.station, target: res.target, verb, toolName };
  }

  if (toolName === 'search_web') {
    const domain = a.domain ? extractHostname(a.domain) : 'web';
    return { station: 'network', target: domain || 'web', verb: 'web', toolName };
  }

  if (toolName === 'read_url_content') {
    const url = a.Url ?? a.url ?? '';
    return { station: 'network', target: extractHostname(url), verb: 'fetch', toolName };
  }

  if (MCP_TOOLS.has(toolName)) {
    const srv = sanitizeLabel(a.ServerName ?? a.serverName ?? '', '');
    const tname = sanitizeLabel(a.ToolName ?? a.toolName ?? '', '');
    const target = srv && tname ? `${srv}:${tname}` : srv || tname || safeTool;
    return {
      station: 'mcp',
      target,
      verb: 'mcp',
      mcpServer: srv || '',
      toolName,
    };
  }

  if (toolName.startsWith('mcp_')) {
    const stripped = safeTool.replace(/^mcp_/, '');
    const srvGuess = stripped.split(/[:_]/, 1)[0] || stripped;
    return {
      station: 'mcp',
      target: stripped,
      verb: 'mcp',
      mcpServer: sanitizeLabel(srvGuess, ''),
      toolName,
    };
  }

  if (toolName === 'invoke_subagent') {
    const typeName = sanitizeLabel(a.TypeName ?? a.typeName ?? '', '');
    if (typeName.toLowerCase() === 'browser') {
      return { station: 'browser', target: 'browser', verb: 'browser', toolName };
    }
    const role = sanitizeLabel(a.Role ?? a.role ?? '', '');
    return { station: 'agents', target: typeName || role || 'subagent', verb: 'agent', toolName };
  }

  if (AGENT_TOOLS.has(toolName)) {
    const verb = toolName === 'send_message' ? 'msg' : 'agent';
    return { station: 'agents', target: safeTool, verb, toolName };
  }

  if (SKILL_TOOLS.has(toolName)) {
    return { station: 'skills', target: safeTool, verb: 'skill', toolName };
  }

  if (toolName === 'manage_task') {
    return { station: 'shell', target: sanitizeLabel(a.Action || 'task', 'task'), verb: 'task', toolName };
  }

  if (toolName.startsWith('browser_') || toolName.startsWith('browser')) {
    return { station: 'browser', target: safeTool, verb: 'browser', toolName };
  }

  return { station: 'shell', target: safeTool, verb: 'run', toolName };
}

/**
 * Classify an Antigravity lifecycle hook payload into a privacy-safe summary.
 * Never includes file contents, full paths, CLI arguments, URL queries/userinfo, or prompt text.
 */
export function classifyHookEvent(payload) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const hookEvent = typeof p.hookEventName === 'string' ? p.hookEventName : '';
  const ok = !p.error;

  switch (hookEvent) {
    case 'SessionStart':
      return {
        station: 'you',
        target: 'session',
        verb: 'start',
        phase: 'instant',
        ok: true,
        toolName: '',
      };
    case 'Stop':
      return {
        station: 'you',
        target: ok ? 'done' : 'stop',
        verb: ok ? 'done' : 'err',
        phase: 'instant',
        ok,
        toolName: '',
      };
    case 'PreInvocation':
      return {
        station: 'model',
        target: sanitizeLabel(p.modelName, 'model'),
        verb: 'think',
        phase: 'start',
        ok: true,
        toolName: '',
      };
    case 'PostInvocation':
      return {
        station: 'model',
        target: sanitizeLabel(p.modelName, 'model'),
        verb: ok ? 'reply' : 'err',
        phase: 'end',
        ok,
        toolName: '',
      };
    case 'PreToolUse': {
      const tc = p.toolCall && typeof p.toolCall === 'object' ? p.toolCall : {};
      const res = classifyTool(tc.name, tc.args);
      return {
        station: res.station,
        target: res.target,
        verb: res.verb,
        mcpServer: res.mcpServer || '',
        phase: 'start',
        ok: true,
        toolName: res.toolName,
      };
    }
    case 'PostToolUse': {
      const tc = p.toolCall && typeof p.toolCall === 'object' ? p.toolCall : {};
      const res = classifyTool(tc.name, tc.args);
      return {
        station: res.station,
        target: res.target,
        verb: ok ? res.verb : 'err',
        mcpServer: res.mcpServer || '',
        phase: 'end',
        ok,
        toolName: res.toolName,
      };
    }
    default:
      return {
        station: 'you',
        target: sanitizeLabel(hookEvent, 'hook'),
        verb: 'hook',
        phase: 'instant',
        ok,
        toolName: '',
      };
  }
}
