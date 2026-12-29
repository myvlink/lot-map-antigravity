import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  classifyHookEvent,
  classifyShellCommand,
  extractHostname,
  sanitizeError,
  sanitizeOutput,
} from '../lib/classify.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const HOOK_BIN = path.join(ROOT, 'bin', 'hook.mjs');
const SERVER_BIN = path.join(ROOT, 'bin', 'server.mjs');

test('privacy: strips URL userinfo, paths, queries, and tokens', () => {
  assert.equal(
    extractHostname('https://admin:supersecret@api.example.com:8443/v1/keys?token=abc123#frag'),
    'api.example.com'
  );
  assert.equal(extractHostname('user:pass123@secret.host/path?a=b'), 'secret.host');
  // Unencoded /, ?, # inside password must never leak into hostname label
  assert.equal(extractHostname('https://user:pa/ss@host.com/x'), 'host.com');
  assert.equal(extractHostname('https://user:pa?ss@host.com/x'), 'host.com');
  assert.equal(extractHostname('https://user:pa#ss@host.com/x'), 'host.com');
  // Ambiguous user:1234 without @ fails closed to 'web'
  assert.equal(extractHostname('user:1234'), 'web');

  const curlEv = classifyHookEvent({
    hookEventName: 'PreToolUse',
    toolCall: {
      id: 't1',
      name: 'run_command',
      args: {
        CommandLine: 'curl -H "Authorization: Bearer sk-live-secret-99999" https://api.stripe.com/v1/charges',
      },
    },
  });
  assert.equal(curlEv.station, 'network');
  assert.equal(curlEv.target, 'curl');
  assert.ok(!JSON.stringify(curlEv).includes('secret'));
  assert.ok(!JSON.stringify(curlEv).includes('stripe'));

  const fileEv = classifyHookEvent({
    hookEventName: 'PreToolUse',
    toolCall: {
      id: 't2',
      name: 'read_file',
      args: { Path: '/Users/alice/private-project/src/auth.ts' },
    },
  });
  assert.equal(fileEv.station, 'files');
  assert.equal(fileEv.target, 'auth.ts');
  assert.ok(!JSON.stringify(fileEv).includes('/Users/alice'));

  const memEv = classifyHookEvent({
    hookEventName: 'PreToolUse',
    toolCall: {
      id: 't3',
      name: 'read_file',
      args: { Path: '/Users/alice/.gemini/antigravity/brain/abc/notes.md' },
    },
  });
  assert.equal(memEv.station, 'memory');
  assert.equal(memEv.target, 'notes.md');

  const skillEv = classifyHookEvent({
    hookEventName: 'PreToolUse',
    toolCall: {
      id: 't4',
      name: 'read_file',
      args: { Path: '/Users/alice/.gemini/antigravity/builtin/skills/plugin/SKILL.md' },
    },
  });
  assert.equal(skillEv.station, 'skills');
  assert.equal(skillEv.target, 'plugin');
});

test('shell classification: files vs network vs shell and wrapper unwrapping', () => {
  assert.deepEqual(classifyShellCommand('cat src/index.ts | grep foo'), {
    station: 'files',
    target: 'cat',
  });
  assert.deepEqual(classifyShellCommand('sudo env FOO=1 /usr/bin/curl -s https://example.com'), {
    station: 'network',
    target: 'curl',
  });
  assert.deepEqual(classifyShellCommand('git push origin main'), {
    station: 'network',
    target: 'git push',
  });
  assert.deepEqual(classifyShellCommand('git -C /repo status'), {
    station: 'shell',
    target: 'git status',
  });
  assert.deepEqual(classifyShellCommand('npm install zod'), {
    station: 'network',
    target: 'npm install',
  });
  assert.deepEqual(classifyShellCommand('bash -c "timeout 5 rm -rf dist"'), {
    station: 'files',
    target: 'rm',
  });
  assert.deepEqual(classifyShellCommand('python3 -c "print(1)"'), {
    station: 'shell',
    target: 'python3',
  });
  // PR #113: subshell parens never stay attached to command name
  assert.deepEqual(classifyShellCommand('(git push origin main)'), {
    station: 'network',
    target: 'git push',
  });
  assert.deepEqual(classifyShellCommand('(rm -rf dist)'), {
    station: 'files',
    target: 'rm',
  });
});

test('tool routing: browser, agents, mcp, you, skills', () => {
  assert.equal(
    classifyHookEvent({
      hookEventName: 'PreToolUse',
      toolCall: { name: 'invoke_subagent', args: { TypeName: 'browser', Role: 'Web' } },
    }).station,
    'browser'
  );
  assert.equal(
    classifyHookEvent({
      hookEventName: 'PreToolUse',
      toolCall: { name: 'invoke_subagent', args: { TypeName: 'research', Role: 'Scout' } },
    }).station,
    'agents'
  );
  const mcp = classifyHookEvent({
    hookEventName: 'PreToolUse',
    toolCall: { name: 'call_mcp_tool', args: { ServerName: 'figma', ToolName: 'get_metadata' } },
  });
  assert.equal(mcp.station, 'mcp');
  assert.equal(mcp.target, 'figma:get_metadata');
  assert.equal(mcp.mcpServer, 'figma');
  const cg = classifyHookEvent({
    hookEventName: 'PreToolUse',
    toolCall: { name: 'call_mcp_tool', args: { ServerName: 'codegraph', ToolName: 'codegraph_explore' } },
  });
  assert.equal(cg.station, 'mcp');
  assert.equal(cg.mcpServer, 'codegraph');
  const c7 = classifyHookEvent({
    hookEventName: 'PreToolUse',
    toolCall: { name: 'call_mcp_tool', args: { ServerName: 'context7', ToolName: 'query-docs' } },
  });
  assert.equal(c7.station, 'mcp');
  assert.equal(c7.mcpServer, 'context7');
  assert.equal(
    classifyHookEvent({
      hookEventName: 'PreToolUse',
      toolCall: { name: 'ask_question', args: {} },
    }).station,
    'you'
  );
  const enterPlan = classifyHookEvent({
    hookEventName: 'PreToolUse',
    toolCall: { name: 'enter_plan_mode', args: {} },
  });
  assert.equal(enterPlan.station, 'you');
  assert.equal(enterPlan.verb, 'plan');
  assert.equal(
    classifyHookEvent({
      hookEventName: 'PreToolUse',
      toolCall: { name: 'search_marketplace', args: {} },
    }).station,
    'skills'
  );
});

test('sanitizeError: redacts secrets and home dirs while keeping readable reasons', () => {
  assert.equal(sanitizeError('exit status 1'), 'exit status 1');
  assert.equal(
    sanitizeError('target content not found in /Users/alice/project/app.ts'),
    'target content not found in ~/project/app.ts'
  );
  const redacted = sanitizeError(
    'Authorization: Bearer sk-live-secret9999 failed for https://admin:pass123@api.example.com?token=xyz987'
  );
  assert.ok(!redacted.includes('sk-live-secret9999'));
  assert.ok(!redacted.includes('pass123'));
  assert.ok(!redacted.includes('xyz987'));
  assert.ok(redacted.includes('Bearer ***'));
  assert.ok(redacted.includes('token=***'));
});

test('sanitizeOutput: strips ANSI, redacts secrets, and keeps tail lines', () => {
  const raw = [
    'line 1',
    'line 2',
    'line 3',
    '\x1b[32mline 4 OK\x1b[0m',
    'Authorization: Bearer sk-live-secret9999 in /Users/alice/app',
    'done password=supersecret',
  ].join('\n');
  const out = sanitizeOutput(raw, 3, 420);
  assert.ok(!out.includes('line 1'));
  assert.ok(!out.includes('\x1b['));
  assert.ok(!out.includes('sk-live-secret9999'));
  assert.ok(!out.includes('supersecret'));
  assert.ok(!out.includes('/Users/alice/'));
  assert.ok(out.includes('line 4 OK'));
  assert.ok(out.includes('Bearer ***'));
  assert.ok(out.includes('~/app'));
  assert.ok(out.includes('password=***'));
});

test('command output: hook capture and server lazy backfill from transcript.jsonl', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lot-map-out-'));
  const transcriptPath = path.join(tmpDir, 'transcript.jsonl');
  fs.writeFileSync(
    transcriptPath,
    [
      JSON.stringify({
        step_index: 7,
        type: 'GENERIC',
        exit_code: 0,
        content: 'step 7 ok\nBearer secret12345\npassed 10/10',
      }),
    ].join('\n') + '\n'
  );

  // Hook captures immediate step output on PostToolUse for run_command
  const res = spawnSync(process.execPath, [HOOK_BIN], {
    input: JSON.stringify({
      hookEventName: 'PostToolUse',
      conversationId: 'conv-out-1',
      stepIdx: 7,
      transcriptPath,
      toolCall: { id: 'cmd-7', name: 'run_command', args: { CommandLine: 'npm test' } },
    }),
    env: { ...process.env, PLUGIN_DATA: tmpDir },
    encoding: 'utf8',
  });
  assert.equal(res.status, 0);
  assert.equal(res.stdout.trim(), '{}');

  // Hook writes step 8 BEFORE transcript contains step 8 (tests server lazy backfill)
  spawnSync(process.execPath, [HOOK_BIN], {
    input: JSON.stringify({
      hookEventName: 'PostToolUse',
      conversationId: 'conv-out-1',
      stepIdx: 8,
      transcriptPath,
      error: 'exit status 1',
      toolCall: { id: 'cmd-8', name: 'run_command', args: { CommandLine: 'npm run lint' } },
    }),
    env: { ...process.env, PLUGIN_DATA: tmpDir },
    encoding: 'utf8',
  });
  fs.appendFileSync(
    transcriptPath,
    JSON.stringify({
      step_index: 8,
      type: 'GENERIC',
      exit_code: 1,
      content: 'ERR! missing semicolon password=topsecret',
    }) + '\n'
  );

  const proc = spawn(process.execPath, [SERVER_BIN, '--data-dir', tmpDir], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let buf = '';
  const pending = new Map();
  proc.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id !== undefined && pending.has(msg.id)) {
        const resolve = pending.get(msg.id);
        pending.delete(msg.id);
        resolve(msg);
      }
    }
  });
  function rpc(id, method, params = {}) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`RPC timeout: ${method}`)), 5000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
      proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }

  try {
    await rpc(1, 'initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'test', version: '1.0.0' },
    });
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

    const call = await rpc(2, 'tools/call', { name: 'open_lot_map', arguments: {} });
    const rows = call.result.structuredContent.rows;
    const r7 = rows.find((r) => r.id === 'conv-out-1:cmd-7');
    const r8 = rows.find((r) => r.id === 'conv-out-1:cmd-8');
    assert.equal(r7?.exitCode, 0);
    assert.ok(r7?.outputPreview.includes('passed 10/10'));
    assert.ok(!r7?.outputPreview.includes('secret12345'));
    assert.equal(r8?.exitCode, 1);
    assert.ok(r8?.outputPreview.includes('missing semicolon password=***'));
    assert.ok(!r8?.outputPreview.includes('topsecret'));
  } finally {
    proc.kill();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('hook contract: outputs {}, exits 0, fails open, extracts transcript context, stays fast', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lot-map-hook-'));
  try {
    // 1. Malformed JSON must still exit 0 and emit {}
    const badRes = spawnSync(process.execPath, [HOOK_BIN], {
      input: '{not valid json',
      env: { ...process.env, PLUGIN_DATA: tmpDir },
      encoding: 'utf8',
    });
    assert.equal(badRes.status, 0);
    assert.equal(badRes.stdout.trim(), '{}');

    // 2. Fake transcript with PLANNER_RESPONSE tokens
    const transcriptPath = path.join(tmpDir, 'transcript.jsonl');
    fs.writeFileSync(
      transcriptPath,
      JSON.stringify({
        type: 'PLANNER_RESPONSE',
        model: 'gemini-4-neon-medium',
        input_tokens: 12345,
        cache_read_tokens: 5000,
        output_tokens: 450,
      }) + '\n'
    );

    // 3. Valid PreInvocation event + latency check
    const start = performance.now();
    const okRes = spawnSync(process.execPath, [HOOK_BIN], {
      input: JSON.stringify({
        hookEventName: 'PreInvocation',
        conversationId: 'conv-test-1',
        modelName: 'gemini-4-neon-medium',
        transcriptPath,
      }),
      env: { ...process.env, PLUGIN_DATA: tmpDir },
      encoding: 'utf8',
    });
    const elapsedMs = performance.now() - start;
    assert.equal(okRes.status, 0);
    assert.equal(okRes.stdout.trim(), '{}');
    assert.ok(elapsedMs < (process.env.CI ? 1500 : 500), `Hook took too long: ${elapsedMs.toFixed(1)}ms`);

    // 4. Valid PreToolUse with secret command
    const toolRes = spawnSync(process.execPath, [HOOK_BIN], {
      input: JSON.stringify({
        hookEventName: 'PreToolUse',
        conversationId: 'conv-test-1',
        toolCall: {
          id: 'call-1',
          name: 'run_command',
          args: { CommandLine: 'curl -u admin:MY_SECRET https://secret.example.com/api' },
        },
      }),
      env: { ...process.env, PLUGIN_DATA: tmpDir },
      encoding: 'utf8',
    });
    assert.equal(toolRes.status, 0);
    assert.equal(toolRes.stdout.trim(), '{}');

    // 5. PostToolUse error preserves sanitized errorText & verb
    const errRes = spawnSync(process.execPath, [HOOK_BIN], {
      input: JSON.stringify({
        hookEventName: 'PostToolUse',
        conversationId: 'conv-test-1',
        error: 'exit status 1 for password=supersecret',
        toolCall: {
          id: 'call-1',
          name: 'run_command',
          args: { CommandLine: 'curl https://secret.example.com/api' },
        },
      }),
      env: { ...process.env, PLUGIN_DATA: tmpDir },
      encoding: 'utf8',
    });
    assert.equal(errRes.status, 0);
    assert.equal(errRes.stdout.trim(), '{}');

    const logContent = fs.readFileSync(path.join(tmpDir, 'events.jsonl'), 'utf8');
    assert.ok(!logContent.includes('MY_SECRET'));
    assert.ok(!logContent.includes('supersecret'));
    assert.ok(!logContent.includes('secret.example.com'));

    const lines = logContent.trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(lines.length, 3);
    assert.equal(lines[0].station, 'model');
    assert.equal(lines[0].context.inputTokens, 12345);
    assert.equal(lines[0].context.cacheReadTokens, 5000);
    assert.equal(lines[1].station, 'network');
    assert.equal(lines[1].target, 'curl');
    assert.equal(lines[1].verb, 'net');
    assert.equal(lines[2].error, true);
    assert.equal(lines[2].errorText, 'exit status 1 for password=***');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('MCP server stdio integration: resource, tools, metadata, snapshot', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lot-map-mcp-'));
  const proc = spawn(process.execPath, [SERVER_BIN, '--data-dir', tmpDir], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  // Seed events across main + subagent sessions
  const now = Date.now();
  fs.writeFileSync(
    path.join(tmpDir, 'events.jsonl'),
    [
      {
        ts: now - 500,
        conversationId: 'conv-mcp-1',
        hookEvent: 'PreInvocation',
        phase: 'start',
        station: 'model',
        target: 'gemini-4-neon-medium',
        toolCallId: '',
        error: false,
        model: 'gemini-4-neon-medium',
      },
      {
        ts: now - 200,
        conversationId: 'conv-mcp-1',
        hookEvent: 'PreToolUse',
        phase: 'start',
        station: 'files',
        target: 'app.ts',
        toolCallId: 'tc-1',
        error: false,
        model: 'gemini-4-neon-medium',
      },
      {
        ts: now - 100,
        conversationId: 'conv-sub-2',
        hookEvent: 'PreToolUse',
        phase: 'start',
        station: 'agents',
        verb: 'agent',
        target: 'research',
        toolCallId: 'tc-2',
        error: false,
        model: 'gemini-4-hydrogen',
      },
      {
        ts: now - 50,
        conversationId: 'conv-mcp-1',
        hookEvent: 'PostToolUse',
        phase: 'end',
        station: 'files',
        verb: 'err',
        target: 'app.ts',
        toolCallId: 'tc-1',
        error: true,
        errorText: 'target content not found',
        model: 'gemini-4-neon-medium',
      },
    ]
      .map((e) => JSON.stringify(e))
      .join('\n') + '\n'
  );

  let buf = '';
  const pending = new Map();

  proc.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id !== undefined && pending.has(msg.id)) {
        const resolve = pending.get(msg.id);
        pending.delete(msg.id);
        resolve(msg);
      }
    }
  });

  function rpc(id, method, params = {}) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`RPC timeout: ${method}`)), 5000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
      proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }

  try {
    const init = await rpc(1, 'initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'test', version: '1.0.0' },
    });
    assert.ok(init.result?.serverInfo?.name === 'lot-map');
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

    const tools = await rpc(2, 'tools/list');
    const openTool = tools.result.tools.find((t) => t.name === 'open_lot_map');
    const pollTool = tools.result.tools.find((t) => t.name === 'poll_lot_map');
    assert.ok(openTool, 'open_lot_map should exist');
    assert.ok(pollTool, 'poll_lot_map should exist');
    assert.equal(openTool._meta?.ui?.resourceUri, 'ui://lot-map/app.html');
    const entrypoints = openTool._meta?.['com.google.antigravity/ui']?.entrypoints || [];
    assert.ok(entrypoints.some((e) => e.type === 'aux_pane'));
    assert.ok(entrypoints.some((e) => e.type === 'global'));
    assert.deepEqual(pollTool._meta?.ui?.visibility, ['app']);

    const res = await rpc(3, 'resources/read', { uri: 'ui://lot-map/app.html' });
    const item = res.result.contents[0];
    assert.equal(item.mimeType, 'text/html;profile=mcp-app');
    assert.ok(item.text.includes('<!doctype html>'));
    assert.ok(!item.text.includes('/*__INLINE_SCRIPT__*/'));

    const call = await rpc(4, 'tools/call', { name: 'open_lot_map', arguments: {} });
    const sc = call.result.structuredContent;
    assert.equal(sc.conversationId, 'all');
    assert.equal(sc.modelActive, true);
    assert.equal(sc.counts.files, 1);
    assert.equal(sc.counts.agents, 1);
    assert.equal(sc.active.length, 1);
    assert.equal(sc.latestSeq, 4);
    assert.deepEqual(
      sc.feed.map((f) => f.seq),
      [1, 2, 3, 4]
    );
    assert.equal(sc.lastErrors.files.errorText, 'target content not found');
    assert.equal(sc.stationRecent.files.length, 1);
    assert.equal(sc.stationRecent.files[0].verb, 'err');
    assert.equal(sc.stationRecent.files[0].errorText, 'target content not found');

    const filtered = await rpc(5, 'tools/call', {
      name: 'poll_lot_map',
      arguments: { conversationId: 'conv-mcp-1' },
    });
    assert.equal(filtered.result.structuredContent.conversationId, 'conv-mcp-1');
    assert.equal(filtered.result.structuredContent.totalEvents, 3);
  } finally {
    proc.kill();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('orchestrator detection: isolates primary model from subagents and pairs planner/executor', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lot-map-orch-'));
  const proc = spawn(process.execPath, [SERVER_BIN, '--data-dir', tmpDir], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const now = Date.now();
  fs.writeFileSync(
    path.join(tmpDir, 'events.jsonl'),
    [
      {
        ts: now - 3000,
        conversationId: 'main-1',
        hookEvent: 'PreInvocation',
        phase: 'start',
        station: 'model',
        target: 'gemini-4-neon-medium',
        toolCallId: '',
        error: false,
        model: 'gemini-4-neon-medium',
      },
      {
        ts: now - 2500,
        conversationId: 'main-1',
        hookEvent: 'PreToolUse',
        phase: 'start',
        station: 'you',
        target: 'exit_plan_mode',
        toolCallId: 'p1',
        error: false,
        model: 'gemini-4-neon-medium',
      },
      {
        ts: now - 2400,
        conversationId: 'main-1',
        hookEvent: 'PostInvocation',
        phase: 'end',
        station: 'model',
        target: 'gemini-4-neon-medium',
        toolCallId: '',
        error: false,
        model: 'gemini-4-neon-medium',
      },
      {
        ts: now - 2000,
        conversationId: 'main-1',
        hookEvent: 'PreInvocation',
        phase: 'start',
        station: 'model',
        target: 'gemini-helium-high',
        toolCallId: '',
        error: false,
        model: 'gemini-helium-high',
      },
      {
        ts: now - 1500,
        conversationId: 'main-1',
        hookEvent: 'PreToolUse',
        phase: 'start',
        station: 'agents',
        target: 'research',
        toolCallId: 'a1',
        error: false,
        model: 'gemini-helium-high',
      },
      {
        ts: now - 1200,
        conversationId: 'sub-9',
        hookEvent: 'SessionStart',
        phase: 'instant',
        station: 'you',
        target: 'session',
        toolCallId: '',
        error: false,
        model: 'gemini-4-hydrogen-tiered-high',
      },
      {
        ts: now - 1000,
        conversationId: 'sub-9',
        hookEvent: 'PreInvocation',
        phase: 'start',
        station: 'model',
        target: 'gemini-4-hydrogen-tiered-high',
        toolCallId: '',
        error: false,
        model: 'gemini-4-hydrogen-tiered-high',
      },
      {
        ts: now - 800,
        conversationId: 'sub-9',
        hookEvent: 'PreToolUse',
        phase: 'start',
        station: 'agents',
        target: 'send_message',
        toolCallId: 's1',
        error: false,
        model: 'gemini-4-hydrogen-tiered-high',
      },
    ]
      .map((e) => JSON.stringify(e))
      .join('\n') + '\n'
  );

  let buf = '';
  const pending = new Map();
  proc.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id !== undefined && pending.has(msg.id)) {
        const resolve = pending.get(msg.id);
        pending.delete(msg.id);
        resolve(msg);
      }
    }
  });
  function rpc(id, method, params = {}) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`RPC timeout: ${method}`)), 5000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
      proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }

  try {
    await rpc(1, 'initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'test', version: '1.0.0' },
    });
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

    const call = await rpc(2, 'tools/call', { name: 'open_lot_map', arguments: {} });
    const sc = call.result.structuredContent;
    assert.equal(sc.primaryConversationId, 'main-1');
    assert.equal(sc.model, 'gemini-helium-high');
    assert.equal(sc.orchestrator?.enabled, true);
    assert.equal(sc.orchestrator?.planner.model, 'gemini-4-neon-medium');
    assert.equal(sc.orchestrator?.executor.model, 'gemini-helium-high');
    assert.equal(sc.orchestrator?.activeRole, 'exec');
    assert.equal(sc.orchestrator?.executor.active, true);
    assert.equal(sc.orchestrator?.planner.active, false);
    const mainMeta = sc.sessions.find((s) => s.conversationId === 'main-1');
    const subMeta = sc.sessions.find((s) => s.conversationId === 'sub-9');
    assert.equal(mainMeta?.isSubagent, false);
    assert.equal(subMeta?.isSubagent, true);
    // PR #71: subagent name propagation and hierarchy card data
    assert.ok(Array.isArray(sc.info.subagents) && sc.info.subagents.length === 1);
    assert.equal(sc.info.subagents[0].name, 'research');
    const subRow = sc.rows.find((r) => r.kind === 'call' && r.isSubagent);
    assert.equal(subRow?.subagentName, 'research');
  } finally {
    proc.kill();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('save_lot_map_prefs: persists prefs.json and applies compact 200k context ring scale', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lot-map-prefs-'));
  const proc = spawn(process.execPath, [SERVER_BIN, '--data-dir', tmpDir], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  fs.writeFileSync(
    path.join(tmpDir, 'events.jsonl'),
    JSON.stringify({
      ts: Date.now() - 1000,
      conversationId: 'p1',
      hookEvent: 'PreInvocation',
      phase: 'start',
      station: 'model',
      target: 'gemini-4-neon-medium',
      toolCallId: '',
      error: false,
      model: 'gemini-4-neon-medium',
      context: { inputTokens: 100000, cacheReadTokens: 0, outputTokens: 200, model: 'gemini-4-neon-medium' },
    }) + '\n'
  );

  let buf = '';
  const pending = new Map();
  proc.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id !== undefined && pending.has(msg.id)) {
        const resolve = pending.get(msg.id);
        pending.delete(msg.id);
        resolve(msg);
      }
    }
  });
  function rpc(id, method, params = {}) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`RPC timeout: ${method}`)), 5000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
      proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }

  try {
    await rpc(1, 'initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'test', version: '1.0.0' },
    });
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

    const fullCall = await rpc(2, 'tools/call', { name: 'open_lot_map', arguments: {} });
    assert.equal(fullCall.result.structuredContent.context.limitTokens, 1_000_000);
    assert.ok(Math.abs(fullCall.result.structuredContent.context.ratio - 0.1) < 0.001);

    const saveCall = await rpc(3, 'tools/call', {
      name: 'save_lot_map_prefs',
      arguments: { contextMode: 'compact', skin: 'night-sky', transparentBg: true, lang: 'ru' },
    });
    const sc = saveCall.result.structuredContent;
    assert.equal(sc.prefs.contextMode, 'compact');
    assert.equal(sc.prefs.skin, 'night-sky');
    assert.equal(sc.prefs.transparentBg, true);
    assert.equal(sc.prefs.lang, 'ru');
    assert.equal(sc.context.limitTokens, 200_000);
    assert.ok(Math.abs(sc.context.ratio - 0.5) < 0.001);
    assert.ok(fs.existsSync(path.join(tmpDir, 'prefs.json')));
  } finally {
    proc.kill();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('analytics: timeByStation, deltaTokens, cacheHitRatio, anomalies, activeSubagents', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lot-map-analytics-'));
  const proc = spawn(process.execPath, [SERVER_BIN, '--data-dir', tmpDir], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const now = Date.now();
  const evs = [
    {
      ts: now - 10000,
      conversationId: 'm1',
      hookEvent: 'PreInvocation',
      phase: 'start',
      station: 'model',
      target: 'gemini-4-neon-medium',
      toolCallId: '',
      error: false,
      model: 'gemini-4-neon-medium',
      context: { inputTokens: 10000, cacheReadTokens: 0, outputTokens: 100, model: 'gemini-4-neon-medium' },
    },
    {
      ts: now - 8500,
      conversationId: 'm1',
      hookEvent: 'PostInvocation',
      phase: 'end',
      station: 'model',
      target: 'gemini-4-neon-medium',
      toolCallId: '',
      error: false,
      model: 'gemini-4-neon-medium',
    },
    // Repeat files:bad.ts 4 times with 2 trailing errors to trigger both loop and errorStreak
    { ts: now - 7000, conversationId: 'm1', hookEvent: 'PreToolUse', phase: 'start', station: 'files', verb: 'edit', target: 'bad.ts', toolCallId: 'f1', error: false, model: 'gemini-4-neon-medium' },
    { ts: now - 6800, conversationId: 'm1', hookEvent: 'PostToolUse', phase: 'end', station: 'files', verb: 'edit', target: 'bad.ts', toolCallId: 'f1', error: false, model: 'gemini-4-neon-medium' },
    { ts: now - 6000, conversationId: 'm1', hookEvent: 'PreToolUse', phase: 'start', station: 'files', verb: 'edit', target: 'bad.ts', toolCallId: 'f2', error: false, model: 'gemini-4-neon-medium' },
    { ts: now - 5800, conversationId: 'm1', hookEvent: 'PostToolUse', phase: 'end', station: 'files', verb: 'edit', target: 'bad.ts', toolCallId: 'f2', error: false, model: 'gemini-4-neon-medium' },
    { ts: now - 5000, conversationId: 'm1', hookEvent: 'PreToolUse', phase: 'start', station: 'files', verb: 'edit', target: 'bad.ts', toolCallId: 'f3', error: false, model: 'gemini-4-neon-medium' },
    { ts: now - 4700, conversationId: 'm1', hookEvent: 'PostToolUse', phase: 'end', station: 'files', verb: 'err', target: 'bad.ts', toolCallId: 'f3', error: true, errorText: 'boom 1', model: 'gemini-4-neon-medium' },
    { ts: now - 4000, conversationId: 'm1', hookEvent: 'PreToolUse', phase: 'start', station: 'files', verb: 'edit', target: 'bad.ts', toolCallId: 'f4', error: false, model: 'gemini-4-neon-medium' },
    { ts: now - 3500, conversationId: 'm1', hookEvent: 'PostToolUse', phase: 'end', station: 'files', verb: 'err', target: 'bad.ts', toolCallId: 'f4', error: true, errorText: 'boom 2', model: 'gemini-4-neon-medium' },
    {
      ts: now - 3000,
      conversationId: 'm1',
      hookEvent: 'PreInvocation',
      phase: 'start',
      station: 'model',
      target: 'gemini-4-neon-medium',
      toolCallId: '',
      error: false,
      model: 'gemini-4-neon-medium',
      context: { inputTokens: 6000, cacheReadTokens: 12000, outputTokens: 200, model: 'gemini-4-neon-medium' },
    },
    // Active subagent call
    { ts: now - 1000, conversationId: 'm1', hookEvent: 'PreToolUse', phase: 'start', station: 'agents', verb: 'agent', target: 'research', toolCallId: 'ag1', error: false, model: 'gemini-4-neon-medium' },
  ];
  fs.writeFileSync(path.join(tmpDir, 'events.jsonl'), evs.map((e) => JSON.stringify(e)).join('\n') + '\n');

  let buf = '';
  const pending = new Map();
  proc.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id !== undefined && pending.has(msg.id)) {
        const resolve = pending.get(msg.id);
        pending.delete(msg.id);
        resolve(msg);
      }
    }
  });
  function rpc(id, method, params = {}) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`RPC timeout: ${method}`)), 5000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
      proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }

  try {
    await rpc(1, 'initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'test', version: '1.0.0' },
    });
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

    const call = await rpc(2, 'tools/call', { name: 'open_lot_map', arguments: {} });
    const sc = call.result.structuredContent;
    assert.ok(sc.timeByStation.model >= 1500);
    assert.ok(sc.timeByStation.files >= 1200);
    assert.ok(Math.abs(sc.context.cacheHitRatio - 12000 / 18000) < 0.001);
    const deltaItem = sc.feed.find((f) => f.deltaTokens === 8000);
    assert.ok(deltaItem, 'expected deltaTokens === 8000 on second context snapshot');
    assert.equal(sc.anomalies.errorStreak?.count, 2);
    assert.equal(sc.anomalies.errorStreak?.errorText, 'boom 2');
    assert.equal(sc.anomalies.loop?.target, 'bad.ts');
    assert.equal(sc.anomalies.loop?.count, 4);
    assert.ok(sc.activeSubagents >= 1);
  } finally {
    proc.kill();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('rows: paired calls, switch marker, turn duration, turnErrors reset, and shared token delta', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lot-map-rows-'));
  const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'lot-map-home-'));
  const fakePluginDir = path.join(fakeHome, '.gemini', 'config', 'plugins', 'lot-map');
  fs.mkdirSync(fakePluginDir, { recursive: true });
  fs.writeFileSync(
    path.join(fakePluginDir, 'plugin.json'),
    JSON.stringify({ name: 'lot-map', version: '0.1.0' })
  );
  fs.writeFileSync(
    path.join(fakePluginDir, 'hooks.json'),
    JSON.stringify({
      'lot-map-observer': {
        PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: 'node ./bin/hook.mjs' }] }],
      },
    })
  );
  fs.writeFileSync(
    path.join(fakePluginDir, 'mcp_config.json'),
    JSON.stringify({ mcpServers: { lot_map: { command: 'node', args: [] } } })
  );
  const proc = spawn(process.execPath, [SERVER_BIN, '--data-dir', tmpDir], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, HOME: fakeHome, USERPROFILE: fakeHome },
  });

  const now = Date.now();
  const evs = [
    // Turn 1 starts on neon
    { ts: now - 10000, conversationId: 'c1', hookEvent: 'PreInvocation', phase: 'start', station: 'model', target: 'gemini-4-neon-medium', toolCallId: '', error: false, model: 'gemini-4-neon-medium', context: { inputTokens: 10000, cacheReadTokens: 0, outputTokens: 50, model: 'gemini-4-neon-medium' } },
    // Error in Turn 1
    { ts: now - 9000, conversationId: 'c1', hookEvent: 'PreToolUse', phase: 'start', station: 'shell', verb: 'run', target: 'npm', toolCallId: 's1', error: false, model: 'gemini-4-neon-medium' },
    { ts: now - 8800, conversationId: 'c1', hookEvent: 'PostToolUse', phase: 'end', station: 'shell', verb: 'err', target: 'npm', toolCallId: 's1', error: true, errorText: 'exit 1', model: 'gemini-4-neon-medium' },
    // Switch to helium mid-turn (resets step pending calls on context baseline 10000)
    { ts: now - 8000, conversationId: 'c1', hookEvent: 'PreInvocation', phase: 'start', station: 'model', target: 'gemini-helium-high', toolCallId: '', error: false, model: 'gemini-helium-high', context: { inputTokens: 10000, cacheReadTokens: 0, outputTokens: 60, model: 'gemini-helium-high' } },
    // 2 parallel calls finishing in one step before context jumps +6000
    { ts: now - 7500, conversationId: 'c1', hookEvent: 'PreToolUse', phase: 'start', station: 'files', verb: 'read', target: 'a.ts', toolCallId: 'f1', error: false, model: 'gemini-helium-high' },
    { ts: now - 7400, conversationId: 'c1', hookEvent: 'PreToolUse', phase: 'start', station: 'files', verb: 'read', target: 'b.ts', toolCallId: 'f2', error: false, model: 'gemini-helium-high' },
    { ts: now - 7200, conversationId: 'c1', hookEvent: 'PostToolUse', phase: 'end', station: 'files', verb: 'read', target: 'a.ts', toolCallId: 'f1', error: false, model: 'gemini-helium-high' },
    { ts: now - 7100, conversationId: 'c1', hookEvent: 'PostToolUse', phase: 'end', station: 'files', verb: 'read', target: 'b.ts', toolCallId: 'f2', error: false, model: 'gemini-helium-high' },
    // Turn 1 Stop with context +6000
    { ts: now - 6000, conversationId: 'c1', hookEvent: 'Stop', phase: 'instant', station: 'you', target: 'done', toolCallId: '', error: false, model: 'gemini-helium-high', context: { inputTokens: 16000, cacheReadTokens: 0, outputTokens: 120, model: 'gemini-helium-high' } },
    // Turn 2 starts -> should reset turnErrors.shell to 0
    { ts: now - 2000, conversationId: 'c1', hookEvent: 'PreInvocation', phase: 'start', station: 'model', target: 'gemini-helium-high', toolCallId: '', error: false, model: 'gemini-helium-high' },
  ];
  fs.writeFileSync(path.join(tmpDir, 'events.jsonl'), evs.map((e) => JSON.stringify(e)).join('\n') + '\n');

  let buf = '';
  const pending = new Map();
  proc.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id !== undefined && pending.has(msg.id)) {
        const resolve = pending.get(msg.id);
        pending.delete(msg.id);
        resolve(msg);
      }
    }
  });
  function rpc(id, method, params = {}) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`RPC timeout: ${method}`)), 5000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
      proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }

  try {
    await rpc(1, 'initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'test', version: '1.0.0' },
    });
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

    const call = await rpc(2, 'tools/call', { name: 'open_lot_map', arguments: {} });
    const sc = call.result.structuredContent;
    const calls = sc.rows.filter((r) => r.kind === 'call');
    const switches = sc.rows.filter((r) => r.kind === 'switch');
    const turns = sc.rows.filter((r) => r.kind === 'turn');

    assert.equal(calls.length, 3);
    assert.equal(switches.length, 1);
    assert.equal(switches[0].fromModel, 'gemini-4-neon-medium');
    assert.equal(switches[0].toModel, 'gemini-helium-high');
    assert.equal(turns.length, 1);
    assert.equal(turns[0].durationMs, 4000);
    // turnErrors reset after Turn 2 started, while total errors still tracks historical error
    assert.equal(sc.turnErrors.shell, 0);
    assert.equal(sc.errors.shell, 1);
    // Shared deltaTokens across the 2 parallel file reads (+3000 each, deltaShared: true)
    const fileA = calls.find((c) => c.target === 'a.ts');
    const fileB = calls.find((c) => c.target === 'b.ts');
    assert.equal(fileA.deltaTokens, 3000);
    assert.equal(fileA.deltaShared, true);
    assert.equal(fileB.deltaTokens, 3000);
    assert.equal(fileB.deltaShared, true);
    assert.equal(sc.tokensByStation.files, 6000);
    // Environment & session info column data
    assert.ok(sc.info && Array.isArray(sc.info.plugins), 'expected info.plugins array');
    assert.ok(
      sc.info.plugins.some((p) => p.dir === 'lot-map'),
      'expected lot-map plugin in info.plugins'
    );
    assert.ok(sc.info.hooks.length > 0, 'expected active hooks in info.hooks');
    assert.ok(sc.info.mcpServers.length > 0, 'expected mcpServers in info.mcpServers');
    assert.ok(Array.isArray(sc.info.sessionModels) && sc.info.sessionModels.length === 2);
    assert.ok(Array.isArray(sc.info.usedSkills));
    assert.ok(Array.isArray(sc.info.usedMcp));
  } finally {
    proc.kill();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    fs.rmSync(fakeHome, { recursive: true, force: true });
  }
});

test('poll_lot_map: returns unchanged when idle with matching sinceSeq, then full snapshot after new event', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lot-map-since-'));
  const logPath = path.join(tmpDir, 'events.jsonl');
  const now = Date.now();
  fs.writeFileSync(
    logPath,
    [
      {
        ts: now - 2000,
        conversationId: 'c-idle',
        hookEvent: 'PreInvocation',
        phase: 'start',
        station: 'model',
        target: 'gemini-4-neon-medium',
        toolCallId: '',
        error: false,
        model: 'gemini-4-neon-medium',
      },
      {
        ts: now - 1500,
        conversationId: 'c-idle',
        hookEvent: 'PostInvocation',
        phase: 'end',
        station: 'model',
        target: 'gemini-4-neon-medium',
        toolCallId: '',
        error: false,
        model: 'gemini-4-neon-medium',
      },
    ]
      .map((e) => JSON.stringify(e))
      .join('\n') + '\n'
  );

  const proc = spawn(process.execPath, [SERVER_BIN, '--data-dir', tmpDir], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let buf = '';
  const pending = new Map();
  proc.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id !== undefined && pending.has(msg.id)) {
        const resolve = pending.get(msg.id);
        pending.delete(msg.id);
        resolve(msg);
      }
    }
  });
  function rpc(id, method, params = {}) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`RPC timeout: ${method}`)), 5000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
      proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }

  try {
    await rpc(1, 'initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'test', version: '1.0.0' },
    });
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

    const initial = await rpc(2, 'tools/call', { name: 'open_lot_map', arguments: {} });
    const latestSeq = initial.result.structuredContent.latestSeq;
    assert.equal(latestSeq, 2);

    const unchanged = await rpc(3, 'tools/call', {
      name: 'poll_lot_map',
      arguments: { sinceSeq: latestSeq },
    });
    assert.equal(unchanged.result.structuredContent.unchanged, true);
    assert.equal(unchanged.result.structuredContent.latestSeq, latestSeq);

    fs.appendFileSync(
      logPath,
      JSON.stringify({
        ts: now - 500,
        conversationId: 'c-idle',
        hookEvent: 'Stop',
        phase: 'instant',
        station: 'you',
        target: 'done',
        toolCallId: '',
        error: false,
        model: 'gemini-4-neon-medium',
      }) + '\n'
    );

    const updated = await rpc(4, 'tools/call', {
      name: 'poll_lot_map',
      arguments: { sinceSeq: latestSeq },
    });
    assert.ok(!updated.result.structuredContent.unchanged);
    assert.equal(updated.result.structuredContent.latestSeq, latestSeq + 1);
  } finally {
    proc.kill();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('readAllEvents: incremental tail-read on append and full reload on truncation', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lot-map-tail-'));
  const logPath = path.join(tmpDir, 'events.jsonl');
  const now = Date.now();
  const mkEv = (offsetMs, toolCallId, target) =>
    JSON.stringify({
      ts: now - offsetMs,
      conversationId: 'c-tail',
      hookEvent: 'PreToolUse',
      phase: 'start',
      station: 'files',
      verb: 'read',
      target,
      toolCallId,
      error: false,
      model: 'gemini-4-neon-medium',
    });

  fs.writeFileSync(logPath, [mkEv(4000, 't1', 'a.ts'), mkEv(3500, 't2', 'b.ts')].join('\n') + '\n');

  const proc = spawn(process.execPath, [SERVER_BIN, '--data-dir', tmpDir], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let buf = '';
  const pending = new Map();
  proc.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id !== undefined && pending.has(msg.id)) {
        const resolve = pending.get(msg.id);
        pending.delete(msg.id);
        resolve(msg);
      }
    }
  });
  function rpc(id, method, params = {}) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`RPC timeout: ${method}`)), 5000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
      proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }

  try {
    await rpc(1, 'initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'test', version: '1.0.0' },
    });
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

    const r1 = await rpc(2, 'tools/call', { name: 'open_lot_map', arguments: {} });
    assert.equal(r1.result.structuredContent.latestSeq, 2);
    assert.equal(r1.result.structuredContent.totalEvents, 2);

    // Append 2 events -> incremental tail-read path
    fs.appendFileSync(logPath, [mkEv(2000, 't3', 'c.ts'), mkEv(1500, 't4', 'd.ts')].join('\n') + '\n');
    const r2 = await rpc(3, 'tools/call', { name: 'poll_lot_map', arguments: {} });
    assert.equal(r2.result.structuredContent.latestSeq, 4);
    assert.equal(r2.result.structuredContent.totalEvents, 4);

    // Truncate/replace with 1 event -> full reload recovery path
    fs.writeFileSync(logPath, mkEv(500, 't9', 'only.ts') + '\n');
    const r3 = await rpc(4, 'tools/call', { name: 'poll_lot_map', arguments: {} });
    assert.equal(r3.result.structuredContent.latestSeq, 1);
    assert.equal(r3.result.structuredContent.totalEvents, 1);
  } finally {
    proc.kill();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('poll_lot_map: returns delta feed (seq > sinceSeq) when new events arrive', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lot-map-delta-'));
  const logPath = path.join(tmpDir, 'events.jsonl');
  const now = Date.now();
  const mkEv = (offsetMs, toolCallId, target) =>
    JSON.stringify({
      ts: now - offsetMs,
      conversationId: 'c-delta',
      hookEvent: 'PreToolUse',
      phase: 'start',
      station: 'files',
      verb: 'read',
      target,
      toolCallId,
      error: false,
      model: 'gemini-4-neon-medium',
    });

  fs.writeFileSync(logPath, [mkEv(5000, 'd1', 'one.ts'), mkEv(4500, 'd2', 'two.ts')].join('\n') + '\n');

  const proc = spawn(process.execPath, [SERVER_BIN, '--data-dir', tmpDir], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let buf = '';
  const pending = new Map();
  proc.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id !== undefined && pending.has(msg.id)) {
        const resolve = pending.get(msg.id);
        pending.delete(msg.id);
        resolve(msg);
      }
    }
  });
  function rpc(id, method, params = {}) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`RPC timeout: ${method}`)), 5000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
      proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }

  try {
    await rpc(1, 'initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'test', version: '1.0.0' },
    });
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

    const init = await rpc(2, 'tools/call', { name: 'open_lot_map', arguments: {} });
    assert.equal(init.result.structuredContent.latestSeq, 2);

    fs.appendFileSync(logPath, [mkEv(2000, 'd3', 'three.ts'), mkEv(1500, 'd4', 'four.ts')].join('\n') + '\n');
    const delta = await rpc(3, 'tools/call', {
      name: 'poll_lot_map',
      arguments: { sinceSeq: 2 },
    });
    const sc = delta.result.structuredContent;
    assert.ok(!sc.unchanged);
    assert.equal(sc.latestSeq, 4);
    assert.deepEqual(
      sc.feed.map((f) => f.seq),
      [3, 4]
    );
    assert.equal(sc.rows.length, 4);
  } finally {
    proc.kill();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('sliding window: latestSeq stays monotonic and delta feed works past MAX_EVENTS_IN_MEMORY (2000)', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lot-map-win-'));
  const logPath = path.join(tmpDir, 'events.jsonl');
  const now = Date.now();
  const mkEv = (i) =>
    JSON.stringify({
      ts: now - (2100 - i) * 10,
      conversationId: 'c-win',
      hookEvent: i % 2 === 0 ? 'PreToolUse' : 'PostToolUse',
      phase: i % 2 === 0 ? 'start' : 'end',
      station: 'mcp',
      verb: 'mcp',
      target: `srv:t_${i}`,
      toolCallId: `w-${Math.floor(i / 2)}`,
      error: false,
      model: 'gemini-helium-high',
    });

  const seed = [];
  for (let i = 0; i < 2005; i++) seed.push(mkEv(i));
  fs.writeFileSync(logPath, seed.join('\n') + '\n');

  const proc = spawn(process.execPath, [SERVER_BIN, '--data-dir', tmpDir], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let buf = '';
  const pending = new Map();
  proc.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id !== undefined && pending.has(msg.id)) {
        const resolve = pending.get(msg.id);
        pending.delete(msg.id);
        resolve(msg);
      }
    }
  });
  function rpc(id, method, params = {}) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`RPC timeout: ${method}`)), 5000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
      proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }

  try {
    await rpc(1, 'initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'test', version: '1.0.0' },
    });
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

    const init = await rpc(2, 'tools/call', { name: 'open_lot_map', arguments: {} });
    assert.equal(init.result.structuredContent.totalEvents, 2000);
    assert.equal(init.result.structuredContent.latestSeq, 2005);

    fs.appendFileSync(logPath, [mkEv(2005), mkEv(2006), mkEv(2007)].join('\n') + '\n');
    const delta = await rpc(3, 'tools/call', {
      name: 'poll_lot_map',
      arguments: { sinceSeq: 2005 },
    });
    const sc = delta.result.structuredContent;
    assert.ok(!sc.unchanged);
    assert.equal(sc.totalEvents, 2000);
    assert.equal(sc.latestSeq, 2008);
    assert.deepEqual(
      sc.feed.map((f) => f.seq),
      [2006, 2007, 2008]
    );
  } finally {
    proc.kill();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

async function queryServerEvents(events) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lot-map-orch-cases-'));
  const proc = spawn(process.execPath, [SERVER_BIN, '--data-dir', tmpDir], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  fs.writeFileSync(
    path.join(tmpDir, 'events.jsonl'),
    events.map((e) => JSON.stringify(e)).join('\n') + '\n'
  );
  let buf = '';
  const pending = new Map();
  proc.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id !== undefined && pending.has(msg.id)) {
        const resolve = pending.get(msg.id);
        pending.delete(msg.id);
        resolve(msg);
      }
    }
  });
  function rpc(id, method, params = {}) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`RPC timeout: ${method}`)), 5000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
      proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }
  try {
    await rpc(1, 'initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'test', version: '1.0.0' },
    });
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    const call = await rpc(2, 'tools/call', { name: 'open_lot_map', arguments: {} });
    return call.result.structuredContent;
  } finally {
    proc.kill();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

test('orchestrator edge case 1: manual between-turn switch (Neon -> Carbon) stays single-core', async () => {
  const now = Date.now();
  const sc = await queryServerEvents([
    { ts: now - 5000, conversationId: 'c1', hookEvent: 'PreInvocation', phase: 'start', station: 'model', target: 'gemini-4-neon-medium', toolCallId: '', error: false, model: 'gemini-4-neon-medium' },
    { ts: now - 4500, conversationId: 'c1', hookEvent: 'PostInvocation', phase: 'end', station: 'model', target: 'gemini-4-neon-medium', toolCallId: '', error: false, model: 'gemini-4-neon-medium' },
    { ts: now - 4000, conversationId: 'c1', hookEvent: 'Stop', phase: 'instant', station: 'you', target: 'done', toolCallId: '', error: false, model: 'gemini-4-neon-medium' },
    { ts: now - 2000, conversationId: 'c1', hookEvent: 'PreInvocation', phase: 'start', station: 'model', target: 'gemini-4-carbon-medium', toolCallId: '', error: false, model: 'gemini-4-carbon-medium' },
    { ts: now - 1500, conversationId: 'c1', hookEvent: 'PreToolUse', phase: 'start', station: 'files', verb: 'read', target: 'app.ts', toolCallId: 'f1', error: false, model: 'gemini-4-carbon-medium' },
    { ts: now - 1400, conversationId: 'c1', hookEvent: 'PostToolUse', phase: 'end', station: 'files', verb: 'read', target: 'app.ts', toolCallId: 'f1', error: false, model: 'gemini-4-carbon-medium' },
  ]);
  assert.equal(sc.orchestrator, null);
  assert.equal(sc.model, 'gemini-4-carbon-medium');
  const sw = sc.rows.find((r) => r.kind === 'switch');
  assert.ok(sw, 'expected switch row');
  assert.equal(sw.fromModel, 'gemini-4-neon-medium');
  assert.equal(sw.toModel, 'gemini-4-carbon-medium');
  assert.ok(sc.info.sessionModels.every((m) => m.role === 'model'));
});

test('orchestrator edge case 2: switching Orchestrator planner from Neon to Carbon keeps Carbon as planner', async () => {
  const now = Date.now();
  const sc = await queryServerEvents([
    { ts: now - 9000, conversationId: 'c2', hookEvent: 'PreInvocation', phase: 'start', station: 'model', target: 'gemini-4-neon-medium', toolCallId: '', error: false, model: 'gemini-4-neon-medium' },
    { ts: now - 8500, conversationId: 'c2', hookEvent: 'PreToolUse', phase: 'start', station: 'you', target: 'exit_plan_mode', toolCallId: 'p1', error: false, model: 'gemini-4-neon-medium' },
    { ts: now - 8400, conversationId: 'c2', hookEvent: 'PostToolUse', phase: 'end', station: 'you', target: 'exit_plan_mode', toolCallId: 'p1', error: false, model: 'gemini-4-neon-medium' },
    { ts: now - 8300, conversationId: 'c2', hookEvent: 'PostInvocation', phase: 'end', station: 'model', target: 'gemini-4-neon-medium', toolCallId: '', error: false, model: 'gemini-4-neon-medium' },
    { ts: now - 8000, conversationId: 'c2', hookEvent: 'PreInvocation', phase: 'start', station: 'model', target: 'gemini-helium-high', toolCallId: '', error: false, model: 'gemini-helium-high' },
    { ts: now - 7000, conversationId: 'c2', hookEvent: 'PostInvocation', phase: 'end', station: 'model', target: 'gemini-helium-high', toolCallId: '', error: false, model: 'gemini-helium-high' },
    { ts: now - 6500, conversationId: 'c2', hookEvent: 'Stop', phase: 'instant', station: 'you', target: 'done', toolCallId: '', error: false, model: 'gemini-helium-high' },
    // Turn 2: planner switched to Carbon
    { ts: now - 1000, conversationId: 'c2', hookEvent: 'PreInvocation', phase: 'start', station: 'model', target: 'gemini-4-carbon-medium', toolCallId: '', error: false, model: 'gemini-4-carbon-medium' },
  ]);
  assert.equal(sc.orchestrator?.enabled, true);
  assert.equal(sc.orchestrator?.planner.model, 'gemini-4-carbon-medium');
  assert.equal(sc.orchestrator?.executor.model, 'gemini-helium-high');
  assert.equal(sc.orchestrator?.activeRole, 'plan');
});

test('orchestrator edge case 3: same-family Neon High (Plan) + Neon Low (Exec) pairs via exit_plan_mode', async () => {
  const now = Date.now();
  const sc = await queryServerEvents([
    { ts: now - 5000, conversationId: 'c3', hookEvent: 'PreInvocation', phase: 'start', station: 'model', target: 'gemini-4-neon-high', toolCallId: '', error: false, model: 'gemini-4-neon-high' },
    { ts: now - 4500, conversationId: 'c3', hookEvent: 'PreToolUse', phase: 'start', station: 'you', target: 'exit_plan_mode', toolCallId: 'p1', error: false, model: 'gemini-4-neon-high' },
    { ts: now - 4400, conversationId: 'c3', hookEvent: 'PostToolUse', phase: 'end', station: 'you', target: 'exit_plan_mode', toolCallId: 'p1', error: false, model: 'gemini-4-neon-high' },
    { ts: now - 4300, conversationId: 'c3', hookEvent: 'PostInvocation', phase: 'end', station: 'model', target: 'gemini-4-neon-high', toolCallId: '', error: false, model: 'gemini-4-neon-high' },
    { ts: now - 2000, conversationId: 'c3', hookEvent: 'PreInvocation', phase: 'start', station: 'model', target: 'gemini-4-neon-low', toolCallId: '', error: false, model: 'gemini-4-neon-low' },
  ]);
  assert.equal(sc.orchestrator?.enabled, true);
  assert.equal(sc.orchestrator?.planner.model, 'gemini-4-neon-high');
  assert.equal(sc.orchestrator?.executor.model, 'gemini-4-neon-low');
  assert.equal(sc.orchestrator?.activeRole, 'exec');
});

test('orchestrator edge case 4: turning Orchestrator off (rejected exit_plan_mode or standalone file edit) resets to null', async () => {
  const now = Date.now();
  // 4a: exit_plan_mode rejected with error (like unknown tool)
  const scErr = await queryServerEvents([
    { ts: now - 9000, conversationId: 'c4a', hookEvent: 'PreInvocation', phase: 'start', station: 'model', target: 'gemini-4-neon-medium', toolCallId: '', error: false, model: 'gemini-4-neon-medium' },
    { ts: now - 8500, conversationId: 'c4a', hookEvent: 'PreToolUse', phase: 'start', station: 'you', target: 'exit_plan_mode', toolCallId: 'p1', error: false, model: 'gemini-4-neon-medium' },
    { ts: now - 8400, conversationId: 'c4a', hookEvent: 'PostToolUse', phase: 'end', station: 'you', target: 'exit_plan_mode', toolCallId: 'p1', error: false, model: 'gemini-4-neon-medium' },
    { ts: now - 8300, conversationId: 'c4a', hookEvent: 'PostInvocation', phase: 'end', station: 'model', target: 'gemini-4-neon-medium', toolCallId: '', error: false, model: 'gemini-4-neon-medium' },
    { ts: now - 8000, conversationId: 'c4a', hookEvent: 'PreInvocation', phase: 'start', station: 'model', target: 'gemini-helium-high', toolCallId: '', error: false, model: 'gemini-helium-high' },
    { ts: now - 7000, conversationId: 'c4a', hookEvent: 'PostInvocation', phase: 'end', station: 'model', target: 'gemini-helium-high', toolCallId: '', error: false, model: 'gemini-helium-high' },
    { ts: now - 6500, conversationId: 'c4a', hookEvent: 'Stop', phase: 'instant', station: 'you', target: 'done', toolCallId: '', error: false, model: 'gemini-helium-high' },
    // Next turn: standalone model attempts exit_plan_mode and fails
    { ts: now - 3000, conversationId: 'c4a', hookEvent: 'PreInvocation', phase: 'start', station: 'model', target: 'gemini-4-neon-medium', toolCallId: '', error: false, model: 'gemini-4-neon-medium' },
    { ts: now - 2500, conversationId: 'c4a', hookEvent: 'PreToolUse', phase: 'start', station: 'you', target: 'exit_plan_mode', toolCallId: 'p2', error: false, model: 'gemini-4-neon-medium' },
    { ts: now - 2400, conversationId: 'c4a', hookEvent: 'PostToolUse', phase: 'end', station: 'you', target: 'exit_plan_mode', toolCallId: 'p2', error: true, errorText: 'unknown tool: exit_plan_mode', model: 'gemini-4-neon-medium' },
  ]);
  assert.equal(scErr.orchestrator, null);

  // 4b: standalone Carbon edits a file directly after Stop without exit_plan_mode
  const scEdit = await queryServerEvents([
    { ts: now - 9000, conversationId: 'c4b', hookEvent: 'PreInvocation', phase: 'start', station: 'model', target: 'gemini-4-neon-medium', toolCallId: '', error: false, model: 'gemini-4-neon-medium' },
    { ts: now - 8500, conversationId: 'c4b', hookEvent: 'PreToolUse', phase: 'start', station: 'you', target: 'exit_plan_mode', toolCallId: 'p1', error: false, model: 'gemini-4-neon-medium' },
    { ts: now - 8400, conversationId: 'c4b', hookEvent: 'PostToolUse', phase: 'end', station: 'you', target: 'exit_plan_mode', toolCallId: 'p1', error: false, model: 'gemini-4-neon-medium' },
    { ts: now - 8300, conversationId: 'c4b', hookEvent: 'PostInvocation', phase: 'end', station: 'model', target: 'gemini-4-neon-medium', toolCallId: '', error: false, model: 'gemini-4-neon-medium' },
    { ts: now - 8000, conversationId: 'c4b', hookEvent: 'PreInvocation', phase: 'start', station: 'model', target: 'gemini-helium-high', toolCallId: '', error: false, model: 'gemini-helium-high' },
    { ts: now - 7000, conversationId: 'c4b', hookEvent: 'PostInvocation', phase: 'end', station: 'model', target: 'gemini-helium-high', toolCallId: '', error: false, model: 'gemini-helium-high' },
    { ts: now - 6500, conversationId: 'c4b', hookEvent: 'Stop', phase: 'instant', station: 'you', target: 'done', toolCallId: '', error: false, model: 'gemini-helium-high' },
    // Next turn: standalone Carbon edits a file without any plan hand-off
    { ts: now - 3000, conversationId: 'c4b', hookEvent: 'PreInvocation', phase: 'start', station: 'model', target: 'gemini-4-carbon-medium', toolCallId: '', error: false, model: 'gemini-4-carbon-medium' },
    { ts: now - 2500, conversationId: 'c4b', hookEvent: 'PreToolUse', phase: 'start', station: 'files', verb: 'edit', target: 'app.ts', toolCallId: 'e1', error: false, model: 'gemini-4-carbon-medium' },
    { ts: now - 2400, conversationId: 'c4b', hookEvent: 'PostToolUse', phase: 'end', station: 'files', verb: 'edit', target: 'app.ts', toolCallId: 'e1', error: false, model: 'gemini-4-carbon-medium' },
  ]);
  assert.equal(scEdit.orchestrator, null);
  assert.equal(scEdit.model, 'gemini-4-carbon-medium');
});
