#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { STATIONS, sanitizeOutput } from '../lib/classify.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLUGIN_ROOT = path.resolve(__dirname, '..');

const APP_URI = 'ui://lot-map/app.html';
const STALE_CALL_MS = 10 * 60 * 1000;
const STALE_MODEL_MS = 5 * 60 * 1000;
const MAX_FEED = 80;
const MAX_ROUTE = 10;
const MAX_SESSIONS = 20;

function parseArgs(argv) {
  let dataDir = '';
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--data-dir' && argv[i + 1]) {
      dataDir = argv[i + 1];
      i++;
    } else if (argv[i].startsWith('--data-dir=')) {
      dataDir = argv[i].slice('--data-dir='.length);
    }
  }
  if (!dataDir) {
    dataDir =
      process.env.PLUGIN_DATA ||
      path.join(os.homedir(), '.gemini', 'config', 'plugin-data', 'lot-map');
  }
  return { dataDir };
}

const { dataDir: DATA_DIR } = parseArgs(process.argv.slice(2));
const LOG_PATH = path.join(DATA_DIR, 'events.jsonl');
const PREFS_PATH = path.join(DATA_DIR, 'prefs.json');
const TRANSCRIPTS_MAP_PATH = path.join(DATA_DIR, 'transcripts.json');

// Cached transcript step output reader (keyed by transcriptPath + mtime + size)
const transcriptStepCache = new Map();

function readTranscriptMap() {
  try {
    return JSON.parse(fs.readFileSync(TRANSCRIPTS_MAP_PATH, 'utf8')) || {};
  } catch {
    return {};
  }
}

function getTranscriptStepMap(transcriptPath) {
  if (!transcriptPath) return null;
  let fd;
  try {
    const stat = fs.statSync(transcriptPath);
    if (!stat.isFile() || stat.size === 0) return null;
    const cached = transcriptStepCache.get(transcriptPath);
    if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
      return cached.steps;
    }
    const readLen = Math.min(stat.size, 128 * 1024);
    const start = stat.size - readLen;
    const buf = Buffer.allocUnsafe(readLen);
    fd = fs.openSync(transcriptPath, 'r');
    const bytesRead = fs.readSync(fd, buf, 0, readLen, start);
    const text = buf.subarray(0, bytesRead).toString('utf8');
    const lines = text.split('\n');
    const startIdx = start > 0 ? 1 : 0;
    const steps = new Map();
    for (let i = startIdx; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || !line.includes('"step_index":')) continue;
      let entry;
      try {
        entry = JSON.parse(line);
      } catch {
        continue;
      }
      if (entry && typeof entry.step_index === 'number') {
        steps.set(entry.step_index, {
          exitCode: typeof entry.exit_code === 'number' ? entry.exit_code : null,
          outputPreview:
            typeof entry.content === 'string' && entry.content.trim()
              ? sanitizeOutput(entry.content)
              : '',
        });
      }
    }
    transcriptStepCache.set(transcriptPath, {
      mtimeMs: stat.mtimeMs,
      size: stat.size,
      steps,
    });
    if (transcriptStepCache.size > 16) {
      const firstKey = transcriptStepCache.keys().next().value;
      transcriptStepCache.delete(firstKey);
    }
    return steps;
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
}

const DEFAULT_PREFS = {
  lang: 'en',
  zoomIdx: 2,
  reducedMotion: false,
  showTimeBar: true,
  showTokenDeltas: true,
  showInfoPanel: true,
  showCommandOutput: true,
  contextMode: 'full',
  skin: 'default',
  transparentBg: false,
};

function normalizePrefs(raw) {
  const p = raw && typeof raw === 'object' ? raw : {};
  const zoomIdx = Number.isInteger(p.zoomIdx) ? Math.min(4, Math.max(0, p.zoomIdx)) : DEFAULT_PREFS.zoomIdx;
  const skin = ['default', 'night-sky', 'amber', 'mono'].includes(p.skin) ? p.skin : 'default';
  const contextMode = p.contextMode === 'compact' ? 'compact' : 'full';
  const lang = p.lang === 'ru' ? 'ru' : 'en';
  return {
    lang,
    zoomIdx,
    reducedMotion: Boolean(p.reducedMotion),
    showTimeBar: p.showTimeBar !== undefined ? Boolean(p.showTimeBar) : true,
    showTokenDeltas: p.showTokenDeltas !== undefined ? Boolean(p.showTokenDeltas) : true,
    showInfoPanel: p.showInfoPanel !== undefined ? Boolean(p.showInfoPanel) : true,
    showCommandOutput: p.showCommandOutput !== undefined ? Boolean(p.showCommandOutput) : true,
    contextMode,
    skin,
    transparentBg: Boolean(p.transparentBg),
  };
}

function readPrefs() {
  try {
    return normalizePrefs(JSON.parse(fs.readFileSync(PREFS_PATH, 'utf8')));
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function writePrefs(patch) {
  const current = readPrefs();
  const next = normalizePrefs({ ...current, ...(patch && typeof patch === 'object' ? patch : {}) });
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpPath = `${PREFS_PATH}.tmp-${process.pid}`;
    fs.writeFileSync(tmpPath, JSON.stringify(next, null, 2) + '\n', 'utf8');
    fs.renameSync(tmpPath, PREFS_PATH);
  } catch {
    // ignore
  }
  prefsVersion++;
  snapshotCache.clear();
  return next;
}

// Lightweight stat cache so polls avoid re-reading/parsing unchanged files.
const MAX_EVENTS_IN_MEMORY = 2000;
let prefsVersion = 0;
let cacheMtimeMs = -1;
let cacheSize = -1;
let cacheOffset = 0;
let cacheBaseSeq = 0;
let cacheRemainder = Buffer.alloc(0);
let cachedEvents = [];
const snapshotCache = new Map();
const needsBackfillSnapshots = new WeakSet();

// Cached plugin/hooks/MCP inventory (60s TTL, never reads config.json)
const ENV_CACHE_TTL_MS = 60_000;
let envCacheTs = 0;
let envCacheData = null;
let envCacheDigest = '';
let envVersion = 0;

function safeReadJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function countSkillDirs(skillsDir) {
  try {
    if (!fs.existsSync(skillsDir)) return 0;
    let count = 0;
    for (const ent of fs.readdirSync(skillsDir, { withFileTypes: true })) {
      if (ent.isDirectory() && fs.existsSync(path.join(skillsDir, ent.name, 'SKILL.md'))) {
        count++;
      }
    }
    return count;
  } catch {
    return 0;
  }
}

function scanPluginsRoot(rootDir, isBuiltin, plugins, hooks, mcpServers) {
  let entries = [];
  try {
    if (!fs.existsSync(rootDir)) return 0;
    entries = fs.readdirSync(rootDir, { withFileTypes: true });
  } catch {
    return 0;
  }
  let skillTotal = 0;
  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const pDir = path.join(rootDir, ent.name);
    const manifest = safeReadJson(path.join(pDir, 'plugin.json')) || {};
    const mcpCfg = safeReadJson(path.join(pDir, 'mcp_config.json'));
    const hooksCfg = safeReadJson(path.join(pDir, 'hooks.json'));
    const skillsCount = countSkillDirs(path.join(pDir, 'skills'));
    skillTotal += skillsCount;
    const hasRules = fs.existsSync(path.join(pDir, 'rules'));

    const pMcpNames =
      mcpCfg && mcpCfg.mcpServers && typeof mcpCfg.mcpServers === 'object'
        ? Object.keys(mcpCfg.mcpServers)
        : [];
    for (const srv of pMcpNames) {
      mcpServers.push({ name: srv, plugin: manifest.displayName || manifest.name || ent.name });
    }

    const pHookEvents = [];
    if (hooksCfg && typeof hooksCfg === 'object') {
      for (const [hookName, spec] of Object.entries(hooksCfg)) {
        if (!spec || typeof spec !== 'object') continue;
        if (spec.enabled === false) continue;
        const evTypes = ['SessionStart', 'PreInvocation', 'PostInvocation', 'PreToolUse', 'PostToolUse', 'Stop'].filter(
          (ev) => Array.isArray(spec[ev]) && spec[ev].length > 0
        );
        if (evTypes.length > 0) {
          hooks.push({
            name: hookName,
            plugin: manifest.displayName || manifest.name || ent.name,
            events: evTypes,
          });
          for (const et of evTypes) {
            if (!pHookEvents.includes(et)) pHookEvents.push(et);
          }
        }
      }
    }

    plugins.push({
      dir: ent.name,
      name: manifest.displayName || manifest.name || ent.name,
      version: manifest.version ? String(manifest.version) : '',
      isBuiltin,
      disabled: Boolean(manifest.disabled),
      skillsCount,
      hasRules,
      hasMcp: pMcpNames.length > 0,
      hasHooks: pHookEvents.length > 0,
      mcpCount: pMcpNames.length,
    });
  }
  return skillTotal;
}

function readEnvInfo() {
  const now = Date.now();
  if (envCacheData && now - envCacheTs < ENV_CACHE_TTL_MS) {
    return envCacheData;
  }
  const home = os.homedir();
  const plugins = [];
  const hooks = [];
  const mcpServers = [];
  let totalSkillsCount = 0;

  totalSkillsCount += scanPluginsRoot(
    path.join(home, '.gemini', 'config', 'plugins'),
    false,
    plugins,
    hooks,
    mcpServers
  );
  totalSkillsCount += scanPluginsRoot(
    path.join(home, '.gemini', 'antigravity', 'builtin', 'plugins'),
    true,
    plugins,
    hooks,
    mcpServers
  );

  plugins.sort((a, b) => {
    if (a.isBuiltin !== b.isBuiltin) return a.isBuiltin ? 1 : -1;
    return a.name.localeCompare(b.name);
  });

  const nextData = { plugins, hooks, mcpServers, totalSkillsCount };
  const digest = JSON.stringify(nextData);
  if (digest !== envCacheDigest) {
    envCacheDigest = digest;
    envVersion++;
  }
  envCacheData = nextData;
  envCacheTs = now;
  return envCacheData;
}

function estimateContextLimit(model) {
  const m = String(model || '').toLowerCase();
  if (m.includes('gemini')) return 1_000_000;
  if (m.includes('claude')) return 200_000;
  if (m.includes('gpt-4.1') || m.includes('gpt-5')) return 1_000_000;
  return 200_000;
}

function parseEventLines(rawBuf, target) {
  let start = 0;
  while (true) {
    const nl = rawBuf.indexOf(0x0a, start);
    if (nl === -1) break;
    const line = rawBuf.subarray(start, nl).toString('utf8').trim();
    start = nl + 1;
    if (!line) continue;
    try {
      const ev = JSON.parse(line);
      if (ev && typeof ev === 'object' && ev.station) {
        target.push(ev);
      }
    } catch {
      // skip malformed lines
    }
  }
  return rawBuf.subarray(start);
}

function readAllEvents() {
  try {
    const stat = fs.statSync(LOG_PATH);
    if (stat.mtimeMs === cacheMtimeMs && stat.size === cacheSize) {
      return cachedEvents;
    }

    if (cacheOffset > 0 && stat.size > cacheOffset) {
      // Incremental tail-read: only parse newly appended bytes
      const toRead = stat.size - cacheOffset;
      const chunk = Buffer.allocUnsafe(toRead);
      const fd = fs.openSync(LOG_PATH, 'r');
      let bytesRead = 0;
      try {
        bytesRead = fs.readSync(fd, chunk, 0, toRead, cacheOffset);
      } finally {
        fs.closeSync(fd);
      }
      const slice = bytesRead === toRead ? chunk : chunk.subarray(0, bytesRead);
      const combined = cacheRemainder.length > 0 ? Buffer.concat([cacheRemainder, slice]) : slice;
      const rem = parseEventLines(combined, cachedEvents);
      cacheRemainder = rem.length > 0 ? Buffer.from(rem) : Buffer.alloc(0);
      cacheOffset += bytesRead;
      if (cachedEvents.length > MAX_EVENTS_IN_MEMORY) {
        const dropped = cachedEvents.length - MAX_EVENTS_IN_MEMORY;
        cacheBaseSeq += dropped;
        cachedEvents = cachedEvents.slice(dropped);
      }
    } else {
      // First load, rotation, truncation, or in-place rewrite
      const raw = fs.readFileSync(LOG_PATH);
      const events = [];
      const rem = parseEventLines(raw, events);
      if (rem.length > 0) {
        const tail = rem.toString('utf8').trim();
        if (tail) {
          try {
            const ev = JSON.parse(tail);
            if (ev && typeof ev === 'object' && ev.station) {
              events.push(ev);
              cacheRemainder = Buffer.alloc(0);
            } else {
              cacheRemainder = Buffer.from(rem);
            }
          } catch {
            cacheRemainder = Buffer.from(rem);
          }
        } else {
          cacheRemainder = Buffer.alloc(0);
        }
      } else {
        cacheRemainder = Buffer.alloc(0);
      }
      if (events.length > MAX_EVENTS_IN_MEMORY) {
        cacheBaseSeq = events.length - MAX_EVENTS_IN_MEMORY;
        cachedEvents = events.slice(cacheBaseSeq);
      } else {
        cacheBaseSeq = 0;
        cachedEvents = events;
      }
      cacheOffset = stat.size;
    }

    cacheMtimeMs = stat.mtimeMs;
    cacheSize = stat.size;
    snapshotCache.clear();
    return cachedEvents;
  } catch {
    cacheMtimeMs = -1;
    cacheSize = -1;
    cacheOffset = 0;
    cacheBaseSeq = 0;
    cacheRemainder = Buffer.alloc(0);
    cachedEvents = [];
    snapshotCache.clear();
    return [];
  }
}

function getSnapshot(requestedConvId) {
  const now = Date.now();
  const events = readAllEvents();
  const envInfo = readEnvInfo();
  const reqKey = typeof requestedConvId === 'string' && requestedConvId.trim() ? requestedConvId.trim() : 'all';
  const sCacheKey = `${reqKey}|${cacheMtimeMs}|${cacheSize}|${prefsVersion}|${envVersion}`;
  const cachedSnap = snapshotCache.get(sCacheKey);
  if (
    cachedSnap &&
    cachedSnap.active.length === 0 &&
    !cachedSnap.modelActive &&
    !needsBackfillSnapshots.has(cachedSnap)
  ) {
    return cachedSnap;
  }

  // Group metadata by conversationId
  const sessionMap = new Map();
  for (const ev of events) {
    const cid = String(ev.conversationId || 'default');
    let meta = sessionMap.get(cid);
    if (!meta) {
      meta = {
        conversationId: cid,
        lastTs: 0,
        eventCount: 0,
        model: '',
        workspace: '',
      };
      sessionMap.set(cid, meta);
    }
    if ((ev.ts || 0) >= meta.lastTs) {
      meta.lastTs = ev.ts || 0;
      if (ev.model) meta.model = String(ev.model);
    }
    if (ev.workspace && !meta.workspace) {
      meta.workspace = String(ev.workspace);
    }
    meta.eventCount++;
  }

  // Default to "all" so main + subagent hooks stream seamlessly without flipping views.
  const trimmedReq = typeof requestedConvId === 'string' ? requestedConvId.trim() : '';
  const selectedConvId =
    !trimmedReq || trimmedReq === 'all'
      ? 'all'
      : sessionMap.has(trimmedReq)
      ? trimmedReq
      : 'all';

  const indexed = [];
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (selectedConvId === 'all' || String(ev.conversationId || 'default') === selectedConvId) {
      indexed.push({ ev, seq: cacheBaseSeq + i + 1 });
    }
  }

  // Distinguish primary conversation vs subagent conversations so subagent models
  // (e.g. hydrogen) never overwrite the center hub label in "all" mode.
  const subagentConvIds = new Set();
  const invokerConvIds = new Set();
  const convEventCounts = new Map();
  const convLastInvocationTs = new Map();

  for (let idx = 0; idx < events.length; idx++) {
    const ev = events[idx];
    const cid = String(ev.conversationId || 'default');
    convEventCounts.set(cid, (convEventCounts.get(cid) || 0) + 1);
    if (ev.hookEvent === 'PreInvocation' || ev.hookEvent === 'PostInvocation') {
      if ((ev.ts || 0) >= (convLastInvocationTs.get(cid) || 0)) {
        convLastInvocationTs.set(cid, Number(ev.ts) || 0);
      }
    }
    if (ev.hookEvent === 'PreToolUse' && ev.station === 'agents') {
      if (ev.target && ev.target !== 'send_message' && ev.target !== 'manage_subagents' && ev.target !== 'define_subagent') {
        invokerConvIds.add(cid);
      }
      if (ev.target === 'send_message') {
        // Subagents reply to parent with send_message; only mark if not an invoker itself
        subagentConvIds.add(cid);
      }
    }
  }
  // If a conversation spawned subagents, it is never itself classified as a pure subagent
  for (const invCid of invokerConvIds) {
    subagentConvIds.delete(invCid);
  }
  // Also mark any conversation whose SessionStart occurred shortly after an invoke_subagent in another conversation
  // and record its role name from the parent's invoke_subagent target (PR #71 subagentNames).
  const subagentNames = new Map();
  let lastSpawnTs = -1;
  let lastSpawnCid = '';
  let lastSpawnName = '';
  for (const ev of events) {
    const cid = String(ev.conversationId || 'default');
    const ts = Number(ev.ts) || 0;
    if (
      ev.hookEvent === 'PreToolUse' &&
      ev.station === 'agents' &&
      ev.target &&
      ev.target !== 'send_message' &&
      ev.target !== 'manage_subagents' &&
      ev.target !== 'define_subagent'
    ) {
      lastSpawnTs = ts;
      lastSpawnCid = cid;
      lastSpawnName = String(ev.target || '');
    } else if (
      ev.hookEvent === 'SessionStart' &&
      lastSpawnCid &&
      cid !== lastSpawnCid &&
      ts >= lastSpawnTs &&
      ts - lastSpawnTs <= 5000 &&
      !invokerConvIds.has(cid)
    ) {
      subagentConvIds.add(cid);
      if (lastSpawnName && !subagentNames.has(cid)) {
        subagentNames.set(cid, lastSpawnName);
      }
    }
  }
  const prefs = readPrefs();

  const sessions = Array.from(sessionMap.values())
    .sort((a, b) => b.lastTs - a.lastTs)
    .slice(0, MAX_SESSIONS)
    .map((meta) => ({
      ...meta,
      isSubagent: subagentConvIds.has(meta.conversationId),
      workspace: meta.workspace || '',
    }));

  let primaryConvId = selectedConvId;
  if (selectedConvId === 'all') {
    const candidates = Array.from(sessionMap.keys()).filter((cid) => !subagentConvIds.has(cid));
    const pool = candidates.length > 0 ? candidates : Array.from(sessionMap.keys());
    pool.sort((a, b) => {
      const countDiff = (convEventCounts.get(b) || 0) - (convEventCounts.get(a) || 0);
      if (countDiff !== 0) return countDiff;
      return (convLastInvocationTs.get(b) || 0) - (convLastInvocationTs.get(a) || 0);
    });
    primaryConvId = pool[0] || '';
  }

  const counts = {};
  const errors = {};
  const turnErrors = {};
  const timeByStation = {};
  const tokensByStation = {};
  const stationRecent = {};
  for (const st of STATIONS) {
    counts[st] = 0;
    errors[st] = 0;
    turnErrors[st] = 0;
    timeByStation[st] = 0;
    tokensByStation[st] = 0;
    stationRecent[st] = [];
  }

  const inflight = new Map();
  const callDurations = new Map();
  const deltaTokensByIdx = new Map();
  const prevTokensByConv = new Map();
  const stepCallsByConv = new Map(); // cid -> array of row objects finished in current step
  const primaryModelInflight = new Map();
  const allModelInflight = new Map();
  const PLANNER_RE = /neon|carbon|argon|pro|opus|plan|orchestrator/i;
  const EXEC_RE = /helium|hydrogen|flash|sonnet|haiku|exec/i;
  const modelStats = new Map(); // model -> { model, count, durationMs, firstIdx, lastTs }
  const plannerModels = new Set();
  const executorModels = new Set();
  const confirmedPlannerModels = new Set();
  const confirmedExecutorModels = new Set();
  let orchestratorActive = false;
  let currentPlanner = '';
  let currentExecutor = '';
  let turnHadPlanHandoff = false;
  let awaitingExecFrom = '';
  let awaitingPlanFrom = '';
  let turnFirstModel = '';
  let pendingExitPlanModel = '';
  let pendingEnterPlanModel = '';
  const lastErrors = {};
  const route = [];
  const rows = [];
  const callRowByKey = new Map();
  const recentToolStarts = []; // for loop detection
  const postToolOutcomes = []; // for error streak detection
  let lastNonModelStation = '';
  let latestModel = '';
  let latestContext = null;
  let lastPrimaryModel = '';
  let lastPrimaryPhase = '';
  let prevPrimarySwitchModel = '';
  let primaryTurnEnded = false;
  let primaryTurnStartTs = 0;

  for (let idx = 0; idx < indexed.length; idx++) {
    const { ev } = indexed[idx];
    const cid = String(ev.conversationId || 'default');
    const isPrimary = !primaryConvId || cid === primaryConvId;
    const isSub = subagentConvIds.has(cid);
    const st = STATIONS.includes(ev.station) ? ev.station : 'shell';
    const ts = Number(ev.ts) || now;
    const isStart = ev.phase === 'start';
    const isEnd = ev.phase === 'end';
    const isInstant = ev.phase === 'instant';
    const verb = ev.verb ? String(ev.verb) : '';
    const errorText = ev.errorText ? String(ev.errorText) : '';

    if (isStart || isInstant) {
      counts[st] = (counts[st] || 0) + 1;
    } else if (isEnd && !ev.toolCallId && ev.hookEvent !== 'PostInvocation') {
      counts[st] = (counts[st] || 0) + 1;
    }

    if (ev.error) {
      errors[st] = (errors[st] || 0) + 1;
      turnErrors[st] = (turnErrors[st] || 0) + 1;
      lastErrors[st] = {
        ts,
        target: String(ev.target || ''),
        verb,
        errorText,
      };
    }

    // Track model invocation timing for all conversations (and active subagents)
    if (ev.hookEvent === 'PreInvocation') {
      allModelInflight.set(cid, { ts, isSub });
    } else if (ev.hookEvent === 'PostInvocation' || ev.hookEvent === 'Stop') {
      const startedAll = allModelInflight.get(cid);
      if (startedAll && ev.hookEvent === 'PostInvocation') {
        const dur = Math.max(0, ts - startedAll.ts);
        if (dur <= STALE_MODEL_MS) {
          timeByStation.model = (timeByStation.model || 0) + dur;
        }
      }
      allModelInflight.delete(cid);
    }

    if (isPrimary) {
      // Reset current-turn errors & track turn start on new primary turn
      if (ev.hookEvent === 'SessionStart') {
        for (const s of STATIONS) turnErrors[s] = 0;
        primaryTurnEnded = false;
        primaryTurnStartTs = 0;
        turnHadPlanHandoff = false;
        awaitingExecFrom = '';
        awaitingPlanFrom = '';
        turnFirstModel = '';
        pendingExitPlanModel = '';
        pendingEnterPlanModel = '';
      } else if (ev.hookEvent === 'PreInvocation' && primaryTurnEnded) {
        for (const s of STATIONS) turnErrors[s] = 0;
        primaryTurnEnded = false;
        primaryTurnStartTs = ts;
        turnHadPlanHandoff = false;
        awaitingExecFrom = '';
        awaitingPlanFrom = '';
        turnFirstModel = ev.model && String(ev.model).trim() !== 'model' ? String(ev.model).trim() : '';
        pendingExitPlanModel = '';
        pendingEnterPlanModel = '';
      } else if (ev.hookEvent === 'PreInvocation' && primaryTurnStartTs === 0) {
        primaryTurnStartTs = ts;
      }

      const mName = ev.model ? String(ev.model).trim() : '';
      if (mName && mName !== 'model' && (ev.hookEvent === 'PreInvocation' || ev.hookEvent === 'PostInvocation')) {
        // Detect Orchestrator / model switch marker
        if (prevPrimarySwitchModel && prevPrimarySwitchModel !== mName && ev.hookEvent === 'PreInvocation') {
          rows.push({
            kind: 'switch',
            id: `sw-${idx}-${ts}`,
            ts,
            fromModel: prevPrimarySwitchModel,
            toModel: mName,
          });
        }
        if (ev.hookEvent === 'PreInvocation' || !prevPrimarySwitchModel) {
          prevPrimarySwitchModel = mName;
        }

        if (ev.hookEvent === 'PreInvocation') {
          if (!turnFirstModel) {
            turnFirstModel = mName;
          }
          if (awaitingExecFrom && mName !== awaitingExecFrom) {
            currentPlanner = awaitingExecFrom;
            currentExecutor = mName;
            plannerModels.add(currentPlanner);
            executorModels.add(currentExecutor);
            confirmedPlannerModels.add(currentPlanner);
            confirmedExecutorModels.add(currentExecutor);
            orchestratorActive = true;
            awaitingExecFrom = '';
          } else if (awaitingPlanFrom && mName !== awaitingPlanFrom) {
            currentExecutor = awaitingPlanFrom;
            currentPlanner = mName;
            plannerModels.add(currentPlanner);
            executorModels.add(currentExecutor);
            confirmedPlannerModels.add(currentPlanner);
            confirmedExecutorModels.add(currentExecutor);
            orchestratorActive = true;
            awaitingPlanFrom = '';
          } else if (turnFirstModel && mName !== turnFirstModel) {
            // Mid-turn model switch (selector is locked mid-turn, so this only happens in Orchestrator)
            orchestratorActive = true;
            turnHadPlanHandoff = true;
            const prev = turnFirstModel;
            if (PLANNER_RE.test(prev) && EXEC_RE.test(mName)) {
              currentPlanner = prev;
              currentExecutor = mName;
            } else if (PLANNER_RE.test(mName) && EXEC_RE.test(prev)) {
              currentPlanner = mName;
              currentExecutor = prev;
            } else if (PLANNER_RE.test(prev) && !PLANNER_RE.test(mName)) {
              currentPlanner = prev;
              currentExecutor = mName;
            } else if (PLANNER_RE.test(mName) && !PLANNER_RE.test(prev)) {
              currentPlanner = mName;
              currentExecutor = prev;
            } else {
              currentPlanner = prev;
              currentExecutor = mName;
            }
            plannerModels.add(currentPlanner);
            executorModels.add(currentExecutor);
          } else if (orchestratorActive && !turnHadPlanHandoff) {
            // Start of a new turn while Orchestrator is active (e.g. planner switched from Neon to Carbon)
            if (
              mName !== currentExecutor &&
              (plannerModels.has(mName) || (PLANNER_RE.test(mName) && !EXEC_RE.test(mName)))
            ) {
              currentPlanner = mName;
            }
          }
        }

        latestModel = mName;
        lastPrimaryModel = mName;
        lastPrimaryPhase = ev.hookEvent;
        let ms = modelStats.get(mName);
        if (!ms) {
          ms = { model: mName, count: 0, durationMs: 0, firstIdx: idx, lastTs: ts };
          modelStats.set(mName, ms);
        }
        if (ev.hookEvent === 'PreInvocation') {
          ms.count++;
          primaryModelInflight.set(cid, { model: mName, ts });
        } else if (ev.hookEvent === 'PostInvocation') {
          const startedPrimary = primaryModelInflight.get(cid);
          if (startedPrimary) {
            const dur = Math.max(0, ts - startedPrimary.ts);
            if (dur <= STALE_MODEL_MS) {
              ms.durationMs += dur;
            }
          }
          primaryModelInflight.delete(cid);
        }
        ms.lastTs = ts;
      } else if (mName && mName !== 'model' && !latestModel) {
        latestModel = mName;
      }

      if (ev.hookEvent === 'Stop') {
        primaryModelInflight.delete(cid);
        const turnDur = primaryTurnStartTs > 0 ? Math.max(0, ts - primaryTurnStartTs) : null;
        rows.push({
          kind: 'turn',
          id: `turn-${idx}-${ts}`,
          ts,
          durationMs: turnDur,
          ok: !ev.error,
        });
        primaryTurnEnded = true;
        primaryTurnStartTs = 0;
      }

      if (ev.hookEvent === 'PreToolUse' && ev.target === 'exit_plan_mode' && lastPrimaryModel) {
        pendingExitPlanModel = lastPrimaryModel;
        plannerModels.add(lastPrimaryModel);
        currentPlanner = lastPrimaryModel;
        orchestratorActive = true;
        turnHadPlanHandoff = true;
        awaitingExecFrom = lastPrimaryModel;
      } else if (ev.hookEvent === 'PostToolUse' && ev.target === 'exit_plan_mode') {
        const pm = pendingExitPlanModel || lastPrimaryModel;
        if (ev.error) {
          if (pm && !confirmedPlannerModels.has(pm)) plannerModels.delete(pm);
          awaitingExecFrom = '';
          turnHadPlanHandoff = false;
          orchestratorActive = false;
          if (currentPlanner === pm) currentPlanner = '';
        } else if (pm) {
          plannerModels.add(pm);
          confirmedPlannerModels.add(pm);
          currentPlanner = pm;
          orchestratorActive = true;
          turnHadPlanHandoff = true;
          awaitingExecFrom = pm;
        }
        pendingExitPlanModel = '';
      } else if (ev.hookEvent === 'PreToolUse' && ev.target === 'enter_plan_mode' && lastPrimaryModel) {
        pendingEnterPlanModel = lastPrimaryModel;
        executorModels.add(lastPrimaryModel);
        currentExecutor = lastPrimaryModel;
        orchestratorActive = true;
        turnHadPlanHandoff = true;
        awaitingPlanFrom = lastPrimaryModel;
      } else if (ev.hookEvent === 'PostToolUse' && ev.target === 'enter_plan_mode') {
        const em = pendingEnterPlanModel || lastPrimaryModel;
        if (ev.error) {
          if (em && !confirmedExecutorModels.has(em)) executorModels.delete(em);
          awaitingPlanFrom = '';
          turnHadPlanHandoff = false;
          orchestratorActive = false;
          if (currentExecutor === em) currentExecutor = '';
        } else if (em) {
          executorModels.add(em);
          confirmedExecutorModels.add(em);
          currentExecutor = em;
          orchestratorActive = true;
          turnHadPlanHandoff = true;
          awaitingPlanFrom = em;
        }
        pendingEnterPlanModel = '';
      } else if (
        !turnHadPlanHandoff &&
        ev.hookEvent === 'PostToolUse' &&
        !ev.error &&
        (ev.verb === 'write' || ev.verb === 'edit')
      ) {
        // Standalone file edits without a plan hand-off indicate Orchestrator Plan Mode is off
        orchestratorActive = false;
      }

      if (ev.context && typeof ev.context === 'object') {
        const inp = Number(ev.context.inputTokens) || 0;
        const cache = Number(ev.context.cacheReadTokens) || 0;
        const out = Number(ev.context.outputTokens) || 0;
        const m = ev.context.model ? String(ev.context.model) : latestModel;
        const total = inp + cache;
        if (total > 0 || out > 0 || m) {
          const fullLimitTokens = estimateContextLimit(m);
          const compactLimitTokens = 200_000;
          const limit =
            prefs.contextMode === 'compact'
              ? Math.min(fullLimitTokens, compactLimitTokens)
              : fullLimitTokens;
          const cacheHitRatio = total > 0 ? Math.min(1, Math.max(0, cache / total)) : 0;
          latestContext = {
            inputTokens: inp,
            cacheReadTokens: cache,
            outputTokens: out,
            totalTokens: total,
            limitTokens: limit,
            fullLimitTokens,
            compactLimitTokens,
            ratio: Math.min(1, Math.max(0, total / limit)),
            cacheHitRatio,
            model: m,
          };
          if (m && !latestModel) latestModel = m;
        }
      }
    }

    // Track per-conversation token deltas (shared across 2-3 parallel calls in same step)
    if (ev.context && typeof ev.context === 'object') {
      const total = (Number(ev.context.inputTokens) || 0) + (Number(ev.context.cacheReadTokens) || 0);
      if (total > 0) {
        const prev = prevTokensByConv.get(cid);
        if (prev !== undefined && total > prev) {
          const delta = total - prev;
          deltaTokensByIdx.set(idx, delta);
          const pendingCalls = stepCallsByConv.get(cid) || [];
          const n = pendingCalls.length;
          if (n === 1) {
            const c = pendingCalls[0];
            c.deltaTokens = (c.deltaTokens || 0) + delta;
            c.deltaShared = false;
            tokensByStation[c.station] = (tokensByStation[c.station] || 0) + delta;
          } else if (n >= 2 && n <= 3) {
            const share = Math.round(delta / n);
            const allSame = pendingCalls.every((c) => c.station === pendingCalls[0].station);
            for (const c of pendingCalls) {
              c.deltaTokens = (c.deltaTokens || 0) + share;
              c.deltaShared = true;
            }
            if (allSame) {
              tokensByStation[pendingCalls[0].station] =
                (tokensByStation[pendingCalls[0].station] || 0) + delta;
            } else {
              for (const c of pendingCalls) {
                tokensByStation[c.station] = (tokensByStation[c.station] || 0) + share;
              }
            }
          } else if (n > 3 && pendingCalls.every((c) => c.station === pendingCalls[0].station)) {
            tokensByStation[pendingCalls[0].station] =
              (tokensByStation[pendingCalls[0].station] || 0) + delta;
          } else {
            tokensByStation.model = (tokensByStation.model || 0) + delta;
          }
        }
        stepCallsByConv.set(cid, []);
        prevTokensByConv.set(cid, total);
      }
    }

    // Track in-flight calls paired by toolCallId + accumulate durations + build logical rows
    let callDur = null;
    if (ev.hookEvent === 'PreToolUse' && st !== 'model') {
      recentToolStarts.push({ station: st, target: String(ev.target || ''), ts });
      if (recentToolStarts.length > 16) recentToolStarts.shift();
    }
    if (ev.hookEvent === 'PostToolUse') {
      postToolOutcomes.push({
        station: st,
        target: String(ev.target || ''),
        error: Boolean(ev.error),
        errorText,
        ts,
      });
      if (postToolOutcomes.length > 20) postToolOutcomes.shift();
    }

    if (ev.toolCallId) {
      const key = `${cid}:${String(ev.toolCallId)}`;
      if (ev.hookEvent === 'PreToolUse') {
        inflight.set(key, {
          id: key,
          cid,
          isSubagent: isSub,
          station: st,
          verb,
          target: String(ev.target || ''),
          startedAt: ts,
        });
        const row = {
          kind: 'call',
          id: key,
          conversationId: cid,
          ts,
          startedAt: ts,
          endedAt: null,
          status: 'running',
          station: st,
          verb,
          target: String(ev.target || ''),
          durationMs: null,
          error: false,
          errorText: '',
          deltaTokens: null,
          deltaShared: false,
          isSubagent: isSub,
          subagentName: isSub ? subagentNames.get(cid) || '' : '',
          mcpServer: ev.mcpServer ? String(ev.mcpServer) : '',
          openUri: ev.openUri ? String(ev.openUri) : '',
          isCommand: false,
          stepIdx: null,
          exitCode: null,
          outputPreview: '',
        };
        callRowByKey.set(key, row);
        rows.push(row);
      } else if (ev.hookEvent === 'PostToolUse') {
        const started = inflight.get(key);
        if (started) {
          callDur = Math.max(0, ts - started.startedAt);
          callDurations.set(idx, callDur);
          if (callDur <= STALE_CALL_MS) {
            timeByStation[st] = (timeByStation[st] || 0) + callDur;
          }
          inflight.delete(key);
        }
        let row = callRowByKey.get(key);
        if (!row) {
          row = {
            kind: 'call',
            id: key,
            conversationId: cid,
            ts,
            startedAt: started ? started.startedAt : ts,
            endedAt: ts,
            status: ev.error ? 'error' : 'done',
            station: st,
            verb,
            target: String(ev.target || ''),
            durationMs: callDur,
            error: Boolean(ev.error),
            errorText,
            deltaTokens: null,
            deltaShared: false,
            isSubagent: isSub,
            subagentName: isSub ? subagentNames.get(cid) || '' : '',
            mcpServer: ev.mcpServer ? String(ev.mcpServer) : '',
            openUri: ev.openUri ? String(ev.openUri) : '',
            isCommand: Boolean(ev.isCommand),
            stepIdx: Number.isFinite(ev.stepIdx) ? ev.stepIdx : null,
            exitCode: typeof ev.exitCode === 'number' ? ev.exitCode : null,
            outputPreview: ev.outputPreview ? String(ev.outputPreview) : '',
          };
          callRowByKey.set(key, row);
          rows.push(row);
        } else {
          row.endedAt = ts;
          row.ts = ts;
          row.status = ev.error ? 'error' : 'done';
          row.durationMs = callDur;
          row.error = Boolean(ev.error);
          row.errorText = errorText;
          if (ev.isCommand) row.isCommand = true;
          if (Number.isFinite(ev.stepIdx)) row.stepIdx = ev.stepIdx;
          if (typeof ev.exitCode === 'number') row.exitCode = ev.exitCode;
          if (ev.outputPreview) row.outputPreview = String(ev.outputPreview);
        }
        const arr = stepCallsByConv.get(cid) || [];
        arr.push(row);
        stepCallsByConv.set(cid, arr);
      }
    }

    // Keep last 3 compact items per station for hover tooltip (prefer completions/errors/instants)
    if (isEnd || isInstant || ev.error) {
      const bucket = stationRecent[st];
      if (bucket) {
        bucket.push({
          ts,
          verb,
          target: String(ev.target || ''),
          error: Boolean(ev.error),
          errorText,
          durationMs: callDur,
        });
        if (bucket.length > 3) bucket.shift();
      }
    }

    // Route legs between non-model stations
    if (st !== 'model' && (isStart || isInstant)) {
      if (lastNonModelStation && lastNonModelStation !== st) {
        route.push({
          from: lastNonModelStation,
          to: st,
          ts,
          error: Boolean(ev.error),
        });
      }
      lastNonModelStation = st;
    }
  }

  // Add live elapsed time for active in-flight calls and model invocations
  let totalDurationMs = 0;
  for (const st of STATIONS) {
    totalDurationMs += timeByStation[st] || 0;
  }
  for (const item of inflight.values()) {
    const elapsed = now - item.startedAt;
    if (elapsed >= 0 && elapsed <= STALE_CALL_MS) {
      timeByStation[item.station] = (timeByStation[item.station] || 0) + elapsed;
      totalDurationMs += elapsed;
    }
  }
  for (const info of allModelInflight.values()) {
    const elapsed = now - info.ts;
    if (elapsed >= 0 && elapsed <= STALE_MODEL_MS) {
      timeByStation.model = (timeByStation.model || 0) + elapsed;
      totalDurationMs += elapsed;
    }
  }

  // Count active subagents (either a subagent conv is mid-flight, or an invoke_subagent tool call is active)
  const activeSubIds = new Set();
  for (const [cid, info] of allModelInflight.entries()) {
    if (info.isSub && now - info.ts <= STALE_MODEL_MS) {
      activeSubIds.add(cid);
    }
  }
  for (const item of inflight.values()) {
    if (now - item.startedAt <= STALE_CALL_MS) {
      if (item.isSubagent) activeSubIds.add(item.cid);
      if (item.station === 'agents' && item.target !== 'send_message' && item.target !== 'manage_subagents') {
        activeSubIds.add(item.id);
      }
    }
  }
  const activeSubagents = activeSubIds.size;

  // Detect anomalies: errorStreak (>= 2 consecutive PostToolUse errors) and loop
  let errorStreak = null;
  let streakCount = 0;
  for (let i = postToolOutcomes.length - 1; i >= 0; i--) {
    if (postToolOutcomes[i].error) {
      streakCount++;
    } else {
      break;
    }
  }
  if (streakCount >= 2) {
    const lastErr = postToolOutcomes[postToolOutcomes.length - 1];
    errorStreak = {
      count: streakCount,
      station: lastErr.station,
      target: lastErr.target,
      errorText: lastErr.errorText,
    };
  }

  let loop = null;
  const recentWindow = recentToolStarts.filter((r) => now - r.ts <= 120_000).slice(-8);
  if (recentWindow.length >= 4) {
    // 1) Check repeated identical (station, target) >= 4 times in recent window
    const pairCounts = new Map();
    for (const r of recentWindow) {
      const k = `${r.station}:${r.target}`;
      pairCounts.set(k, (pairCounts.get(k) || 0) + 1);
    }
    for (const [k, cnt] of pairCounts.entries()) {
      if (cnt >= 4) {
        const sep = k.indexOf(':');
        loop = {
          stations: [k.slice(0, sep)],
          target: k.slice(sep + 1),
          count: cnt,
        };
        break;
      }
    }
    // 2) Check A -> B -> A -> B ping-pong cycle at the tail
    if (!loop) {
      const tail = recentWindow.slice(-4);
      if (
        tail[0].station !== tail[1].station &&
        tail[0].station === tail[2].station &&
        tail[1].station === tail[3].station
      ) {
        loop = {
          stations: [tail[0].station, tail[1].station],
          target: '',
          count: 4,
        };
      }
    }
  }

  let modelActive = false;
  let activePrimaryModel = '';
  for (const info of primaryModelInflight.values()) {
    if (now - info.ts <= STALE_MODEL_MS) {
      modelActive = true;
      activePrimaryModel = info.model;
      break;
    }
  }

  // Detect dual-model Orchestrator (Plan + Execute) ONLY when real orchestration hand-offs occurred
  let orchestrator = null;
  if (orchestratorActive && currentPlanner) {
    const plannerModel = currentPlanner;
    let executorModel = currentExecutor && currentExecutor !== plannerModel ? currentExecutor : '';
    if (!executorModel && modelStats.size >= 2) {
      const candidates = Array.from(modelStats.values())
        .filter((m) => m.model !== plannerModel)
        .sort((a, b) => b.lastTs - a.lastTs);
      const picked =
        candidates.find((c) => executorModels.has(c.model)) ||
        candidates.find((c) => EXEC_RE.test(c.model) && !PLANNER_RE.test(c.model)) ||
        candidates.find((c) => EXEC_RE.test(c.model)) ||
        candidates[0];
      if (picked) executorModel = picked.model;
    }

    if (plannerModel && executorModel && plannerModel !== executorModel) {
      const pStat = modelStats.get(plannerModel);
      const eStat = modelStats.get(executorModel);
      const effectiveActiveModel = activePrimaryModel || (modelActive ? lastPrimaryModel : '');
      let activeRole = 'idle';
      if (effectiveActiveModel === plannerModel) activeRole = 'plan';
      else if (effectiveActiveModel === executorModel) activeRole = 'exec';
      else if (lastPrimaryModel === plannerModel) activeRole = 'plan';
      else if (lastPrimaryModel === executorModel) activeRole = 'exec';

      orchestrator = {
        enabled: true,
        activeRole,
        lastPhase: lastPrimaryPhase,
        planner: {
          model: plannerModel,
          count: pStat?.count || 0,
          durationMs: pStat?.durationMs || 0,
          active: modelActive && effectiveActiveModel === plannerModel,
        },
        executor: {
          model: executorModel,
          count: eStat?.count || 0,
          durationMs: eStat?.durationMs || 0,
          active: modelActive && effectiveActiveModel === executorModel,
        },
      };
    }
  }

  // Drop stale active calls older than 10 minutes
  const active = [];
  for (const item of inflight.values()) {
    if (now - item.startedAt <= STALE_CALL_MS) {
      active.push({
        id: item.id,
        station: item.station,
        verb: item.verb || '',
        target: item.target,
        startedAt: item.startedAt,
        isSubagent: Boolean(item.isSubagent),
      });
    }
  }

  // Build compact feed with monotonic seq for exact client-side diffing
  const feedStart = Math.max(0, indexed.length - MAX_FEED);
  const feed = [];
  for (let idx = feedStart; idx < indexed.length; idx++) {
    const { ev, seq } = indexed[idx];
    const cid = String(ev.conversationId || 'default');
    feed.push({
      id: `${seq}-${ev.ts || 0}-${ev.toolCallId || idx}-${ev.phase || ''}`,
      seq,
      conversationId: cid,
      isSubagent: subagentConvIds.has(cid),
      subagentName: subagentConvIds.has(cid) ? subagentNames.get(cid) || '' : '',
      mcpServer: ev.mcpServer ? String(ev.mcpServer) : '',
      ts: Number(ev.ts) || now,
      hookEvent: String(ev.hookEvent || ''),
      phase: String(ev.phase || 'instant'),
      station: STATIONS.includes(ev.station) ? ev.station : 'shell',
      verb: ev.verb ? String(ev.verb) : '',
      target: String(ev.target || ''),
      toolCallId: ev.toolCallId ? `${cid}:${String(ev.toolCallId)}` : '',
      error: Boolean(ev.error),
      errorText: ev.errorText ? String(ev.errorText) : '',
      durationMs: callDurations.has(idx) ? callDurations.get(idx) : null,
      deltaTokens: deltaTokensByIdx.has(idx) ? deltaTokensByIdx.get(idx) : null,
    });
  }

  const lastEntry = indexed.length > 0 ? indexed[indexed.length - 1] : null;
  const latestTs = lastEntry ? Number(lastEntry.ev.ts) || 0 : 0;
  const latestSeq = lastEntry ? lastEntry.seq : 0;

  // Lazily backfill exitCode/outputPreview for recent completed run_command rows if transcript flushed after PostToolUse
  const trimmedRows = rows.slice(-100);
  let _needsBackfill = false;
  if (prefs.showCommandOutput) {
    let tMap = null;
    const recentSliceStart = Math.max(0, trimmedRows.length - 30);
    for (let ri = recentSliceStart; ri < trimmedRows.length; ri++) {
      const r = trimmedRows[ri];
      if (
        r.kind === 'call' &&
        r.isCommand &&
        r.status !== 'running' &&
        !r.outputPreview &&
        Number.isFinite(r.stepIdx)
      ) {
        if (!tMap) tMap = readTranscriptMap();
        const tp = tMap[r.conversationId];
        if (!tp) continue;
        const stepMap = getTranscriptStepMap(tp);
        const found = stepMap && stepMap.get(r.stepIdx);
        const isRecent = now - (r.endTs || r.startTs || 0) < 30_000;
        if (found) {
          if (r.exitCode === null && found.exitCode !== null) r.exitCode = found.exitCode;
          if (found.outputPreview) {
            r.outputPreview = found.outputPreview;
          } else if (isRecent) {
            _needsBackfill = true;
          }
        } else if (isRecent) {
          _needsBackfill = true;
        }
      }
    }
  }

  // Aggregate session-used skills, MCP tools, and all models (primary + subagents)
  const usedSkillsMap = new Map();
  const usedMcpMap = new Map();
  const mcpServerStats = new Map(); // serverName -> { count, active }
  const allModelsMap = new Map();
  const allModelStartTs = new Map();
  const subagentMetaMap = new Map(); // cid -> { conversationId, name, model, startedAt, lastTs, callCount, currentAction, active }

  for (const { ev } of indexed) {
    const cid = String(ev.conversationId || 'default');
    const ts = Number(ev.ts) || 0;
    const isStartOrInst = ev.phase === 'start' || ev.phase === 'instant';
    if (isStartOrInst && ev.station === 'skills' && ev.target) {
      const k = String(ev.target);
      usedSkillsMap.set(k, (usedSkillsMap.get(k) || 0) + 1);
    }
    if (isStartOrInst && ev.verb === 'mcp' && ev.target) {
      const k = String(ev.target);
      usedMcpMap.set(k, (usedMcpMap.get(k) || 0) + 1);
    }
    if (ev.mcpServer) {
      const srv = String(ev.mcpServer);
      let ms = mcpServerStats.get(srv);
      if (!ms) {
        ms = { count: 0, active: false };
        mcpServerStats.set(srv, ms);
      }
      if (isStartOrInst) ms.count++;
    }
    const isSub = subagentConvIds.has(cid);
    if (isSub) {
      let sm = subagentMetaMap.get(cid);
      if (!sm) {
        sm = {
          conversationId: cid,
          name: subagentNames.get(cid) || 'subagent',
          model: ev.model ? String(ev.model) : '',
          startedAt: ts,
          lastTs: ts,
          callCount: 0,
          currentAction: '',
          active: false,
        };
        subagentMetaMap.set(cid, sm);
      }
      if (ts > 0 && ts < sm.startedAt) sm.startedAt = ts;
      if (ts >= sm.lastTs) sm.lastTs = ts;
      if (ev.model && String(ev.model) !== 'model') sm.model = String(ev.model);
      if (ev.hookEvent === 'PreToolUse' && ev.target) {
        sm.callCount++;
        const v = ev.verb && ev.verb !== ev.target ? `${ev.verb} ` : '';
        sm.currentAction = `${v}${ev.target}`;
      }
    }
    const mName = ev.model ? String(ev.model).trim() : '';
    if (mName && mName !== 'model' && (ev.hookEvent === 'PreInvocation' || ev.hookEvent === 'PostInvocation')) {
      const roleKey = isSub
        ? 'subagent'
        : orchestrator?.planner.model === mName
        ? 'plan'
        : orchestrator?.executor.model === mName
        ? 'exec'
        : orchestrator?.enabled && confirmedPlannerModels.has(mName)
        ? 'plan'
        : orchestrator?.enabled && confirmedExecutorModels.has(mName)
        ? 'exec'
        : 'model';
      const mk = `${mName}|${roleKey}`;
      let entry = allModelsMap.get(mk);
      if (!entry) {
        entry = { model: mName, role: roleKey, count: 0, durationMs: 0 };
        allModelsMap.set(mk, entry);
      }
      if (ev.hookEvent === 'PreInvocation') {
        entry.count++;
        allModelStartTs.set(cid, Number(ev.ts) || 0);
      } else if (ev.hookEvent === 'PostInvocation') {
        const stTs = allModelStartTs.get(cid);
        if (stTs && (Number(ev.ts) || 0) >= stTs) {
          const d = (Number(ev.ts) || 0) - stTs;
          if (d <= STALE_MODEL_MS) entry.durationMs += d;
        }
        allModelStartTs.delete(cid);
      }
    }
  }

  // Mark active MCP servers from in-flight calls
  for (const item of inflight.values()) {
    if (item.verb === 'mcp' && now - item.startedAt <= STALE_CALL_MS) {
      const srv = String(item.target || '').split(':', 1)[0];
      if (srv) {
        let ms = mcpServerStats.get(srv);
        if (!ms) {
          ms = { count: 1, active: true };
          mcpServerStats.set(srv, ms);
        } else {
          ms.active = true;
        }
      }
    }
  }

  // Mark active subagents from in-flight model/tool calls
  for (const [cid, sm] of subagentMetaMap.entries()) {
    const mInfo = allModelInflight.get(cid);
    const hasModelFlight = mInfo && now - mInfo.ts <= STALE_MODEL_MS;
    const hasToolFlight = Array.from(inflight.values()).some(
      (it) => it.cid === cid && now - it.startedAt <= STALE_CALL_MS
    );
    sm.active = Boolean(hasModelFlight || hasToolFlight);
    sm.durationMs = Math.max(0, (sm.active ? now : sm.lastTs) - sm.startedAt);
  }
  const subagents = Array.from(subagentMetaMap.values())
    .sort((a, b) => (a.active !== b.active ? (a.active ? -1 : 1) : b.lastTs - a.lastTs))
    .slice(0, 6);

  const usedSkills = Array.from(usedSkillsMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);
  const usedMcp = Array.from(usedMcpMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);
  const roleOrder = { plan: 0, exec: 1, model: 2, subagent: 3 };
  const sessionModels = Array.from(allModelsMap.values()).sort(
    (a, b) => (roleOrder[a.role] ?? 9) - (roleOrder[b.role] ?? 9) || b.count - a.count
  );
  const mergedMcp = envInfo.mcpServers.map((m) => {
    const st = mcpServerStats.get(m.name) || { count: 0, active: false };
    return { ...m, count: st.count, active: st.active };
  });
  for (const [srv, st] of mcpServerStats.entries()) {
    if (!mergedMcp.some((m) => m.name === srv)) {
      mergedMcp.push({ name: srv, plugin: 'external', count: st.count, active: st.active });
    }
  }

  const result = {
    now,
    prefs,
    conversationId: selectedConvId,
    primaryConversationId: primaryConvId,
    sessions,
    model: latestModel || 'model',
    modelActive,
    activeSubagents,
    orchestrator,
    counts,
    errors,
    turnErrors,
    timeByStation,
    totalDurationMs,
    tokensByStation,
    anomalies: {
      errorStreak,
      loop,
    },
    lastErrors,
    stationRecent,
    active,
    route: route.slice(-MAX_ROUTE),
    rows: trimmedRows,
    feed,
    context: latestContext,
    info: {
      ...envInfo,
      mcpServers: mergedMcp,
      subagents,
      usedSkills,
      usedMcp,
      sessionModels,
    },
    totalEvents: indexed.length,
    latestTs,
    latestSeq,
  };
  if (_needsBackfill) {
    needsBackfillSnapshots.add(result);
  } else if (active.length === 0 && !modelActive) {
    snapshotCache.set(sCacheKey, result);
    if (snapshotCache.size > 16) {
      snapshotCache.delete(snapshotCache.keys().next().value);
    }
  }
  return result;
}

function resetEvents(conversationId) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!conversationId || conversationId === 'all') {
      fs.writeFileSync(LOG_PATH, '', 'utf8');
    } else {
      const events = readAllEvents();
      const kept = events.filter(
        (e) => String(e.conversationId || 'default') !== String(conversationId)
      );
      const body = kept.map((e) => JSON.stringify(e)).join('\n');
      const tmpPath = `${LOG_PATH}.tmp-${process.pid}`;
      fs.writeFileSync(tmpPath, body ? `${body}\n` : '', 'utf8');
      fs.renameSync(tmpPath, LOG_PATH);
    }
    cacheMtimeMs = -1;
    cacheSize = -1;
    cacheOffset = 0;
    cacheBaseSeq = 0;
    cacheRemainder = Buffer.alloc(0);
    cachedEvents = [];
    snapshotCache.clear();
  } catch {
    // ignore
  }
}

let appHtmlCacheKey = '';
let appHtmlCacheText = '';

function readAppHtml() {
  const htmlPath =
    process.env.LOT_MAP_APP_HTML || path.join(PLUGIN_ROOT, 'dist', 'app.html');
  try {
    const stat = fs.statSync(htmlPath);
    const key = `${htmlPath}|${stat.mtimeMs}|${stat.size}`;
    if (key === appHtmlCacheKey && appHtmlCacheText) return appHtmlCacheText;
    const text = fs.readFileSync(htmlPath, 'utf8');
    appHtmlCacheKey = key;
    appHtmlCacheText = text;
    return text;
  } catch {
    return fs.readFileSync(htmlPath, 'utf8');
  }
}

const server = new McpServer({
  name: 'lot-map',
  version: '0.1.0',
});

server.resource(
  'lot-map-app',
  APP_URI,
  {
    mimeType: 'text/html;profile=mcp-app',
    description: 'Lot Map interactive radial activity visualization',
    _meta: {
      ui: {
        prefersBorder: false,
      },
    },
  },
  async () => {
    const html = readAppHtml();
    return {
      contents: [
        {
          uri: APP_URI,
          mimeType: 'text/html;profile=mcp-app',
          text: html,
          _meta: {
            ui: {
              prefersBorder: false,
            },
          },
        },
      ],
    };
  }
);

server.registerTool(
  'open_lot_map',
  {
    title: 'Lot Map',
    description:
      'Open the live radial Lot Map activity monitor in the side pane or inline.',
    inputSchema: {
      conversationId: z.string().optional(),
    },
    _meta: {
      ui: {
        resourceUri: APP_URI,
      },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: 'Lot Map' },
          { type: 'global', title: 'Lot Map' },
        ],
      },
    },
  },
  async (args) => {
    const snapshot = getSnapshot(args?.conversationId);
    const label = snapshot.totalEvents
      ? `Lot Map opened (${snapshot.totalEvents} events).`
      : 'Lot Map opened.';
    return {
      content: [{ type: 'text', text: label }],
      structuredContent: snapshot,
    };
  }
);

server.registerTool(
  'poll_lot_map',
  {
    title: 'Poll Lot Map',
    description: 'Fetch latest sanitized activity snapshot for the Lot Map UI.',
    inputSchema: {
      conversationId: z.string().optional(),
      sinceSeq: z.number().optional(),
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async (args) => {
    const snapshot = getSnapshot(args?.conversationId);
    if (
      typeof args?.sinceSeq === 'number' &&
      args.sinceSeq === snapshot.latestSeq &&
      snapshot.active.length === 0 &&
      !snapshot.modelActive &&
      snapshot.activeSubagents === 0 &&
      !needsBackfillSnapshots.has(snapshot)
    ) {
      return {
        content: [],
        structuredContent: {
          unchanged: true,
          now: Date.now(),
          latestSeq: snapshot.latestSeq,
        },
      };
    }
    const outSnapshot =
      typeof args?.sinceSeq === 'number' &&
      args.sinceSeq > 0 &&
      args.sinceSeq < snapshot.latestSeq
        ? {
            ...snapshot,
            feed: snapshot.feed.filter((f) => f.seq > args.sinceSeq),
          }
        : snapshot;
    return {
      content: [],
      structuredContent: outSnapshot,
    };
  }
);

server.registerTool(
  'reset_lot_map',
  {
    title: 'Reset Lot Map',
    description: 'Clear recorded activity events for the selected session or all sessions.',
    inputSchema: {
      conversationId: z.string().optional(),
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async (args) => {
    resetEvents(args?.conversationId);
    const snapshot = getSnapshot(args?.conversationId);
    return {
      content: [],
      structuredContent: snapshot,
    };
  }
);

server.registerTool(
  'save_lot_map_prefs',
  {
    title: 'Save Lot Map Preferences',
    description: 'Persist Lot Map UI preferences locally in plugin data directory.',
    inputSchema: {
      lang: z.enum(['en', 'ru']).optional(),
      zoomIdx: z.number().int().min(0).max(4).optional(),
      reducedMotion: z.boolean().optional(),
      showTimeBar: z.boolean().optional(),
      showTokenDeltas: z.boolean().optional(),
      showInfoPanel: z.boolean().optional(),
      showCommandOutput: z.boolean().optional(),
      contextMode: z.enum(['full', 'compact']).optional(),
      skin: z.enum(['default', 'night-sky', 'amber', 'mono']).optional(),
      transparentBg: z.boolean().optional(),
      conversationId: z.string().optional(),
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async (args) => {
    const { conversationId, ...patch } = args || {};
    writePrefs(patch);
    const snapshot = getSnapshot(conversationId);
    return {
      content: [],
      structuredContent: snapshot,
    };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
