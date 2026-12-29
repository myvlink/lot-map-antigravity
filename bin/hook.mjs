#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { classifyHookEvent, sanitizeError, sanitizeLabel, sanitizeOutput } from '../lib/classify.mjs';

const MAX_LOG_BYTES = 4 * 1024 * 1024;
const KEEP_LOG_BYTES = 1 * 1024 * 1024;
const TRANSCRIPT_TAIL_BYTES = 32 * 1024;
const TRANSCRIPT_OUT_TAIL_BYTES = 64 * 1024;

function getDataDir() {
  return (
    process.env.PLUGIN_DATA ||
    path.join(os.homedir(), '.gemini', 'config', 'plugin-data', 'lot-map')
  );
}

function readTranscriptContext(transcriptPath) {
  if (typeof transcriptPath !== 'string' || !transcriptPath) return null;
  let fd;
  try {
    const stat = fs.statSync(transcriptPath);
    if (!stat.isFile() || stat.size === 0) return null;
    const readLen = Math.min(stat.size, TRANSCRIPT_TAIL_BYTES);
    const start = stat.size - readLen;
    const buf = Buffer.allocUnsafe(readLen);
    fd = fs.openSync(transcriptPath, 'r');
    const bytesRead = fs.readSync(fd, buf, 0, readLen, start);
    const text = buf.subarray(0, bytesRead).toString('utf8');
    const lines = text.split('\n');
    // If we started mid-file, skip the possibly truncated first line
    const startIdx = start > 0 ? 1 : 0;

    for (let i = lines.length - 1; i >= startIdx; i--) {
      const line = lines[i].trim();
      if (!line || !line.includes('PLANNER_RESPONSE')) continue;
      let entry;
      try {
        entry = JSON.parse(line);
      } catch {
        continue;
      }
      if (entry && entry.type === 'PLANNER_RESPONSE') {
        const inputTokens = Number(entry.input_tokens) || 0;
        const cacheReadTokens = Number(entry.cache_read_tokens) || 0;
        const outputTokens = Number(entry.output_tokens) || 0;
        const model = sanitizeLabel(entry.model || '', '');
        if (inputTokens > 0 || cacheReadTokens > 0 || outputTokens > 0 || model) {
          return {
            inputTokens,
            cacheReadTokens,
            outputTokens,
            model,
          };
        }
      }
    }
  } catch {
    return null;
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore
      }
    }
  }
  return null;
}

function readTranscriptStepOutput(transcriptPath, stepIdx) {
  if (typeof transcriptPath !== 'string' || !transcriptPath || !Number.isFinite(stepIdx)) {
    return null;
  }
  let fd;
  try {
    const stat = fs.statSync(transcriptPath);
    if (!stat.isFile() || stat.size === 0) return null;
    const readLen = Math.min(stat.size, TRANSCRIPT_OUT_TAIL_BYTES);
    const start = stat.size - readLen;
    const buf = Buffer.allocUnsafe(readLen);
    fd = fs.openSync(transcriptPath, 'r');
    const bytesRead = fs.readSync(fd, buf, 0, readLen, start);
    const text = buf.subarray(0, bytesRead).toString('utf8');
    const lines = text.split('\n');
    const startIdx = start > 0 ? 1 : 0;

    for (let i = lines.length - 1; i >= startIdx; i--) {
      const line = lines[i].trim();
      if (!line || !line.includes(`"step_index":${stepIdx}`)) continue;
      let entry;
      try {
        entry = JSON.parse(line);
      } catch {
        continue;
      }
      if (entry && entry.step_index === stepIdx) {
        const exitCode = typeof entry.exit_code === 'number' ? entry.exit_code : null;
        const outputPreview =
          typeof entry.content === 'string' && entry.content.trim()
            ? sanitizeOutput(entry.content)
            : '';
        return { exitCode, outputPreview };
      }
    }
  } catch {
    return null;
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore
      }
    }
  }
  return null;
}

function recordTranscriptPath(dataDir, conversationId, transcriptPath) {
  if (typeof transcriptPath !== 'string' || !transcriptPath || !conversationId) return;
  try {
    const mapPath = path.join(dataDir, 'transcripts.json');
    let map = {};
    try {
      map = JSON.parse(fs.readFileSync(mapPath, 'utf8')) || {};
    } catch {
      map = {};
    }
    if (map[conversationId] === transcriptPath) return;
    map[conversationId] = transcriptPath;
    // Keep last 40 conversations
    const keys = Object.keys(map);
    if (keys.length > 40) {
      for (const k of keys.slice(0, keys.length - 40)) delete map[k];
    }
    const tmpPath = `${mapPath}.tmp-${process.pid}`;
    fs.writeFileSync(tmpPath, JSON.stringify(map), 'utf8');
    fs.renameSync(tmpPath, mapPath);
  } catch {
    // fail open
  }
}

function rotateIfNeeded(logPath) {
  try {
    const stat = fs.statSync(logPath);
    if (stat.size <= MAX_LOG_BYTES) return;
    const readLen = Math.min(stat.size, KEEP_LOG_BYTES);
    const start = stat.size - readLen;
    const fd = fs.openSync(logPath, 'r');
    const buf = Buffer.allocUnsafe(readLen);
    try {
      fs.readSync(fd, buf, 0, readLen, start);
    } finally {
      fs.closeSync(fd);
    }
    const text = buf.toString('utf8');
    const firstNl = text.indexOf('\n');
    const trimmed = firstNl >= 0 ? text.slice(firstNl + 1) : text;
    const tmpPath = `${logPath}.tmp-${process.pid}`;
    fs.writeFileSync(tmpPath, trimmed, 'utf8');
    fs.renameSync(tmpPath, logPath);
  } catch {
    // Fail open — never break the agent loop
  }
}

function main() {
  let raw = '';
  try {
    raw = fs.readFileSync(0, 'utf8');
  } catch {
    return;
  }
  if (!raw || !raw.trim()) return;

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return;
  }
  if (!payload || typeof payload !== 'object') return;

  const hookEvent = typeof payload.hookEventName === 'string' ? payload.hookEventName : '';
  const classified = classifyHookEvent(payload);
  const tc = payload.toolCall && typeof payload.toolCall === 'object' ? payload.toolCall : null;

  const errorText = payload.error ? sanitizeError(payload.error) : '';

  let workspace = '';
  if (Array.isArray(payload.workspacePaths) && typeof payload.workspacePaths[0] === 'string') {
    const rawWs = payload.workspacePaths[0].replace(/\\/g, '/').replace(/\/+$/, '');
    const baseWs = path.posix.basename(rawWs);
    if (baseWs && baseWs.toLowerCase() !== 'scratch') {
      workspace = sanitizeLabel(baseWs, '');
    }
  }

  const record = {
    ts: Date.now(),
    conversationId: sanitizeLabel(payload.conversationId || 'default', 'default'),
    hookEvent: sanitizeLabel(hookEvent, ''),
    phase: classified.phase,
    station: classified.station,
    verb: classified.verb || '',
    target: classified.target,
    toolCallId: tc && typeof tc.id === 'string' ? sanitizeLabel(tc.id, '') : '',
    error: Boolean(payload.error),
    errorText,
    model: sanitizeLabel(payload.modelName || '', ''),
  };
  if (workspace) {
    record.workspace = workspace;
  }
  if (classified.mcpServer) {
    record.mcpServer = classified.mcpServer;
  }
  if (
    tc &&
    tc.args &&
    typeof tc.args === 'object' &&
    typeof tc.name === 'string' &&
    /^(?:read_file|write_file|edit_file|view_file|replace_file_content|multi_replace_file_content)$/.test(
      tc.name
    )
  ) {
    const rawPath = tc.args.Path ?? tc.args.TargetFile ?? tc.args.AbsolutePath ?? '';
    if (typeof rawPath === 'string' && path.isAbsolute(rawPath)) {
      record.openUri = 'file://' + encodeURI(rawPath.replace(/\\/g, '/'));
    }
  }

  if (
    hookEvent === 'PreInvocation' ||
    hookEvent === 'PostInvocation' ||
    hookEvent === 'Stop'
  ) {
    const ctx = readTranscriptContext(payload.transcriptPath);
    if (ctx) {
      record.context = ctx;
      if (!record.model && ctx.model) {
        record.model = ctx.model;
      }
    }
  }

  if (
    hookEvent === 'PostToolUse' &&
    tc &&
    tc.name === 'run_command' &&
    Number.isFinite(Number(payload.stepIdx))
  ) {
    const sIdx = Number(payload.stepIdx);
    record.stepIdx = sIdx;
    record.isCommand = true;
    const stepOut = readTranscriptStepOutput(payload.transcriptPath, sIdx);
    if (stepOut) {
      if (stepOut.exitCode !== null) record.exitCode = stepOut.exitCode;
      if (stepOut.outputPreview) record.outputPreview = stepOut.outputPreview;
    }
  }

  const dataDir = getDataDir();
  fs.mkdirSync(dataDir, { recursive: true });
  if (
    payload.transcriptPath &&
    (hookEvent === 'SessionStart' ||
      hookEvent === 'PreInvocation' ||
      (hookEvent === 'PostToolUse' && tc && tc.name === 'run_command'))
  ) {
    recordTranscriptPath(dataDir, record.conversationId, payload.transcriptPath);
  }
  const logPath = path.join(dataDir, 'events.jsonl');
  fs.appendFileSync(logPath, `${JSON.stringify(record)}\n`, 'utf8');
  if (hookEvent === 'Stop') {
    rotateIfNeeded(logPath);
  }
}

try {
  main();
} catch {
  // Always fail open and never emit errors to stdout
}
process.stdout.write('{}\n');
