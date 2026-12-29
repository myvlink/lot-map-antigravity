import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import { z } from 'zod';

type StationId =
  | 'model'
  | 'you'
  | 'files'
  | 'shell'
  | 'network'
  | 'browser'
  | 'agents'
  | 'skills'
  | 'memory'
  | 'mcp';

type Lang = 'ru' | 'en';

interface SessionMeta {
  conversationId: string;
  lastTs: number;
  eventCount: number;
  model: string;
  isSubagent?: boolean;
  workspace?: string;
}

interface ActiveCall {
  id: string;
  station: StationId;
  verb?: string;
  target: string;
  startedAt: number;
  isSubagent?: boolean;
}

interface RouteLeg {
  from: StationId;
  to: StationId;
  ts: number;
  error: boolean;
}

interface FeedItem {
  id: string;
  seq: number;
  conversationId?: string;
  ts: number;
  hookEvent: string;
  phase: 'start' | 'end' | 'instant';
  station: StationId;
  verb?: string;
  target: string;
  toolCallId: string;
  error: boolean;
  errorText?: string;
  durationMs: number | null;
  deltaTokens?: number | null;
  isSubagent?: boolean;
}

interface LogicalCallRow {
  kind: 'call';
  id: string;
  ts: number;
  startedAt: number;
  endedAt: number | null;
  status: 'running' | 'done' | 'error';
  station: StationId;
  verb?: string;
  target: string;
  durationMs: number | null;
  error: boolean;
  errorText?: string;
  deltaTokens: number | null;
  deltaShared?: boolean;
  isSubagent?: boolean;
  subagentName?: string;
  mcpServer?: string;
  openUri?: string;
  isCommand?: boolean;
  exitCode?: number | null;
  outputPreview?: string;
}

interface LogicalSwitchRow {
  kind: 'switch';
  id: string;
  ts: number;
  fromModel: string;
  toModel: string;
}

interface LogicalTurnRow {
  kind: 'turn';
  id: string;
  ts: number;
  durationMs: number | null;
  ok: boolean;
}

type LogicalRow = LogicalCallRow | LogicalSwitchRow | LogicalTurnRow;

interface StationRecentItem {
  ts: number;
  verb?: string;
  target: string;
  error: boolean;
  errorText?: string;
  durationMs: number | null;
}

interface StationErrorInfo {
  ts: number;
  target: string;
  verb?: string;
  errorText?: string;
}

interface ContextStats {
  inputTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
  totalTokens: number;
  limitTokens: number;
  ratio: number;
  cacheHitRatio?: number;
  model: string;
}

interface OrchestratorRole {
  model: string;
  count: number;
  durationMs?: number;
  active: boolean;
}

interface OrchestratorInfo {
  enabled: boolean;
  activeRole: 'plan' | 'exec' | 'idle';
  lastPhase?: string;
  planner: OrchestratorRole;
  executor: OrchestratorRole;
}

interface AnomaliesInfo {
  errorStreak: {
    count: number;
    station: StationId;
    target: string;
    errorText?: string;
  } | null;
  loop: {
    stations: StationId[];
    target: string;
    count: number;
  } | null;
}

interface EnvPlugin {
  dir: string;
  name: string;
  version: string;
  isBuiltin: boolean;
  disabled: boolean;
  skillsCount: number;
  hasRules: boolean;
  hasMcp: boolean;
  hasHooks: boolean;
  mcpCount: number;
}

interface EnvHook {
  name: string;
  plugin: string;
  events: string[];
}

interface EnvMcp {
  name: string;
  plugin: string;
  count?: number;
  active?: boolean;
}

interface EnvSubagent {
  conversationId: string;
  name: string;
  model: string;
  active: boolean;
  currentAction: string;
  startedAt: number;
  durationMs: number;
  callCount: number;
}

interface LotMapPrefs {
  lang: Lang;
  zoomIdx: number;
  reducedMotion: boolean;
  showTimeBar: boolean;
  showTokenDeltas: boolean;
  showInfoPanel: boolean;
  showCommandOutput: boolean;
  contextMode: 'full' | 'compact';
  skin: 'default' | 'night-sky' | 'amber' | 'mono';
  transparentBg: boolean;
}

interface SessionModelStat {
  model: string;
  role: 'plan' | 'exec' | 'subagent' | 'model';
  count: number;
  durationMs: number;
}

interface EnvInfo {
  plugins: EnvPlugin[];
  hooks: EnvHook[];
  mcpServers: EnvMcp[];
  subagents?: EnvSubagent[];
  totalSkillsCount: number;
  usedSkills: Array<{ name: string; count: number }>;
  usedMcp: Array<{ name: string; count: number }>;
  sessionModels: SessionModelStat[];
}

interface Snapshot {
  unchanged?: boolean;
  now: number;
  prefs?: LotMapPrefs;
  conversationId: string;
  primaryConversationId?: string;
  sessions: SessionMeta[];
  model: string;
  modelActive?: boolean;
  activeSubagents?: number;
  orchestrator?: OrchestratorInfo | null;
  counts: Record<StationId, number>;
  errors: Record<StationId, number>;
  turnErrors?: Partial<Record<StationId, number>>;
  timeByStation?: Partial<Record<StationId, number>>;
  totalDurationMs?: number;
  tokensByStation?: Partial<Record<StationId, number>>;
  anomalies?: AnomaliesInfo;
  lastErrors?: Partial<Record<StationId, StationErrorInfo>>;
  stationRecent?: Partial<Record<StationId, StationRecentItem[]>>;
  active: ActiveCall[];
  route: RouteLeg[];
  rows?: LogicalRow[];
  feed: FeedItem[];
  context: ContextStats | null;
  info?: EnvInfo;
  totalEvents: number;
  latestTs: number;
  latestSeq?: number;
}

interface Pulse {
  station: StationId;
  fromStation: StationId;
  isSubagent: boolean;
  direction: 'out' | 'in' | 'ring' | 'switch';
  startedAt: number;
  durationMs: number;
  error: boolean;
  touched: boolean;
  calloutText: string;
  lane: number;
  colorOverride?: string;
}

interface PulseSlot {
  group: SVGGElement;
  tail: SVGLineElement;
  halo: SVGCircleElement;
  core: SVGCircleElement;
  visible: boolean;
}

interface CalloutSlot {
  group: SVGGElement;
  bg: SVGRectElement;
  text: SVGTextElement;
  activeText: string;
  error: boolean;
  shownAt: number;
  holdUntil: number;
  fadeMs: number;
}

interface StationDef {
  id: StationId;
  color: string;
  label: Record<Lang, string>;
  angleDeg?: number;
}

const CX = 230;
const CY = 198;
const RING_R = 138;
const HUB_R = 42;
const CTX_R = 50;
const NODE_R = 13.5;
const INNER_TIMER_R = 16.8;
const OUTER_TIMER_R = 20.5;
const PLAN_COLOR = '#a78bfa';
const EXEC_COLOR = '#2dd4bf';
const SVG_NS = 'http://www.w3.org/2000/svg';
const PULSE_DURATION_MS = 460;
const RETURN_DELAY_MS = 420;
const STAGGER_MS = 110;
const MAX_BACKLOG_MS = 1200;
const PULSE_POOL_SIZE = 48;
const MAX_ORBIT_DOTS = 6;
const ZOOM_LEVELS = [0.75, 0.9, 1.0, 1.2, 1.45];

// Minimal crisp stroke icons in a 16×16 coordinate system centered at (0,0)
const STATION_ICON_PATHS: Record<StationId, string> = {
  model: 'M0 -5.5 L4.5 -2.5 L4.5 2.5 L0 5.5 L-4.5 2.5 L-4.5 -2.5 Z',
  you: 'M0 -4.8 A2.3 2.3 0 1 0 0 -0.2 A2.3 2.3 0 1 0 0 -4.8 M-4.6 5 A4.6 3.8 0 0 1 4.6 5',
  files: 'M-3.8 -5.5 L1.4 -5.5 L4 -2.9 L4 5.5 L-3.8 5.5 Z M1.4 -5.5 L1.4 -2.9 L4 -2.9',
  shell: 'M-4.6 -3.2 L-1.2 0 L-4.6 3.2 M0.6 3.5 L4.8 3.5',
  network: 'M0 -5.4 A5.4 5.4 0 1 0 0 5.4 A5.4 5.4 0 1 0 0 -5.4 M-5.4 0 L5.4 0 M0 -5.4 A2.6 5.4 0 0 0 0 5.4 A2.6 5.4 0 0 0 0 -5.4',
  browser: 'M-5.2 -4.2 L5.2 -4.2 L5.2 4.2 L-5.2 4.2 Z M-5.2 -1.6 L5.2 -1.6 M-3.3 -2.9 L-3.2 -2.9 M-1.5 -2.9 L-1.4 -2.9',
  agents: 'M0 -4.8 A1.6 1.6 0 1 0 0 -1.6 A1.6 1.6 0 1 0 0 -4.8 M-4.2 2.4 A1.6 1.6 0 1 0 -4.2 5.6 A1.6 1.6 0 1 0 -4.2 2.4 M4.2 2.4 A1.6 1.6 0 1 0 4.2 5.6 A1.6 1.6 0 1 0 4.2 2.4 M-1.2 -2 L-3.2 2.6 M1.2 -2 L3.2 2.6 M-2.6 4 L2.6 4',
  skills: 'M0 -5.6 L1.4 -1.4 L5.6 0 L1.4 1.4 L0 5.6 L-1.4 1.4 L-5.6 0 L-1.4 -1.4 Z',
  memory: 'M-4.6 -3.4 A4.6 1.7 0 1 0 4.6 -3.4 A4.6 1.7 0 1 0 -4.6 -3.4 M-4.6 -3.4 L-4.6 3.4 A4.6 1.7 0 0 0 4.6 3.4 L4.6 -3.4 M-4.6 0 A4.6 1.7 0 0 0 4.6 0',
  mcp: 'M-2.2 -5.4 L-2.2 -1.6 M2.2 -5.4 L2.2 -1.6 M-4.6 -1.6 L4.6 -1.6 L4.6 0.6 A4.6 4.6 0 0 1 -4.6 0.6 Z M0 5.2 L0 6.4',
};

const STATION_DEFS: StationDef[] = [
  { id: 'model', color: '#38bdf8', label: { ru: 'Модель', en: 'Model' } },
  { id: 'you', color: '#f59e0b', label: { ru: 'Вы', en: 'You' }, angleDeg: 90 },
  { id: 'memory', color: '#a855f7', label: { ru: 'Память', en: 'Memory' }, angleDeg: 130 },
  { id: 'skills', color: '#ec4899', label: { ru: 'Скиллы', en: 'Skills' }, angleDeg: 170 },
  { id: 'agents', color: '#818cf8', label: { ru: 'Агенты', en: 'Agents' }, angleDeg: 210 },
  { id: 'browser', color: '#14b8a6', label: { ru: 'Браузер', en: 'Browser' }, angleDeg: 250 },
  { id: 'network', color: '#0ea5e9', label: { ru: 'Сеть', en: 'Network' }, angleDeg: 290 },
  { id: 'shell', color: '#f97316', label: { ru: 'Терминал', en: 'Shell' }, angleDeg: 330 },
  { id: 'files', color: '#10b981', label: { ru: 'Файлы', en: 'Files' }, angleDeg: 10 },
  { id: 'mcp', color: '#06b6d4', label: { ru: 'MCP', en: 'MCP' }, angleDeg: 50 },
];

const STATION_MAP = new Map<StationId, StationDef>(STATION_DEFS.map((s) => [s.id, s]));
const OUTER_STATIONS = STATION_DEFS.filter((s) => s.id !== 'model');

const I18N = {
  en: {
    allLive: 'All (Live)',
    clear: 'Clear',
    recent: 'Recent calls',
    empty: 'No calls yet.',
    calls: 'calls',
    errShort: 'err',
    context: 'ctx',
    plan: 'Plan',
    exec: 'Exec',
    planning: 'Planning',
    executing: 'Executing',
    thinking: 'Thinking',
    orch: 'ORCH',
    errorsOnly: 'Errors',
    noErrors: 'No errors.',
    running: 'running',
    chat: 'Chat',
    subagent: 'Subagent',
    reducedMotion: 'Reduced motion',
    showTimeBar: 'Time breakdown bar',
    showTokenDeltas: 'Context cost (+Δtok)',
    errStreak: 'errors in a row',
    loopWarn: 'Loop',
    cacheHit: 'cache',
    input: 'in',
    output: 'out',
    turnDone: 'Turn done',
    turnStopped: 'Turn stopped',
    idle: 'Idle',
    infoBtn: 'Info',
    modelsTitle: 'Models & Context',
    sessionUsedTitle: 'Used this session',
    pluginsTitle: 'Plugins',
    hooksMcpTitle: 'Hooks & MCP',
    noneYet: 'None yet',
    builtin: 'built-in',
    rules: 'rules',
    skillsWord: 'skills',
    skinLabel: 'Theme skin',
    ctxScaleLabel: 'Context ring',
    ctxFull: 'Full (1M)',
    ctxCompact: 'Compact (200k)',
    transparentLabel: 'Transparent bg',
    subagentsTitle: 'Subagents',
    sendDiag: '↗ Chat',
    sendDiagDone: '✓ Sent',
    showCmdOut: 'Command output',
    feedSearchPlaceholder: 'Filter…',
    copy: 'Copy',
    copySummary: 'Summary',
    copySummaryTitle: 'Copy Markdown session summary',
    copySummaryDone: 'Copied',
    legendTitle: 'Legend',
  },
  ru: {
    allLive: 'Все (Live)',
    clear: 'Сброс',
    recent: 'Последние вызовы',
    empty: 'Вызовов пока нет.',
    calls: 'вызовов',
    errShort: 'ош.',
    context: 'контекст',
    plan: 'План',
    exec: 'Код',
    planning: 'Планирует',
    executing: 'Выполняет',
    thinking: 'Думает',
    orch: 'Оркестратор',
    errorsOnly: 'Ошибки',
    noErrors: 'Ошибок нет.',
    running: 'выполняется',
    chat: 'Чат',
    subagent: 'Субагент',
    reducedMotion: 'Плавный режим (без точек)',
    showTimeBar: 'Полоска времени по станциям',
    showTokenDeltas: 'Прирост токенов (+Δtok)',
    errStreak: 'ошибок подряд',
    loopWarn: 'Цикл',
    cacheHit: 'кэш',
    input: 'вход',
    output: 'выход',
    turnDone: 'Ход завершён',
    turnStopped: 'Ход остановлен',
    idle: 'Ожидание',
    infoBtn: 'Инфо',
    modelsTitle: 'Модели и контекст',
    sessionUsedTitle: 'Использовано в сессии',
    pluginsTitle: 'Плагины',
    hooksMcpTitle: 'Хуки и MCP',
    noneYet: 'Пока нет',
    builtin: 'встр.',
    rules: 'правила',
    skillsWord: 'скиллы',
    skinLabel: 'Скин',
    ctxScaleLabel: 'Шкала кольца',
    ctxFull: 'Полное (1M)',
    ctxCompact: 'Компакт (200k)',
    transparentLabel: 'Прозрачный фон',
    subagentsTitle: 'Субагенты',
    sendDiag: '↗ В чат',
    sendDiagDone: '✓ Отпр.',
    showCmdOut: 'Вывод команд',
    feedSearchPlaceholder: 'Фильтр…',
    copy: 'Копировать',
    copySummary: 'Отчёт',
    copySummaryTitle: 'Скопировать сводку сессии в Markdown',
    copySummaryDone: 'Скопировано',
    legendTitle: 'Легенда',
  },
};

function stationPos(id: StationId): { x: number; y: number; angleRad: number } {
  const def = STATION_MAP.get(id);
  if (!def || def.angleDeg === undefined) return { x: CX, y: CY, angleRad: 0 };
  const rad = (def.angleDeg * Math.PI) / 180;
  return {
    x: CX + Math.cos(rad) * RING_R,
    y: CY + Math.sin(rad) * RING_R,
    angleRad: rad,
  };
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string>,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  }
  if (text !== undefined) node.textContent = text;
  return node;
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string | number>
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  }
  return node;
}

function createMiniIcon(station: StationId, color: string): SVGSVGElement {
  const icon = svgEl('svg', {
    viewBox: '-7 -7 14 14',
    width: 12,
    height: 12,
    fill: 'none',
  });
  icon.appendChild(
    svgEl('path', {
      d: STATION_ICON_PATHS[station] || STATION_ICON_PATHS.shell,
      stroke: color,
      'stroke-width': 1.5,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    })
  );
  return icon;
}

function fmtTokens(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${Math.round(n / 1_000)}k`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}

function shortModel(model: string): string {
  if (!model || model === 'model') return 'model';
  const trimmed = model.trim();
  const orchMatch = trimmed.match(/^gemini-pro-orchestrator-([a-z0-9]+)$/i);
  if (orchMatch) {
    return `orch-${orchMatch[1].toLowerCase()}`.slice(0, 12);
  }
  if (/^gemini-pro-orchestrator$/i.test(trimmed)) {
    return 'orchestrator';
  }
  let s = trimmed
    .replace(/^gemini[- ](\d+(?:\.\d+)?[- ])?(?=[a-z])/i, '')
    .replace(/^gemini[- ]/i, '')
    .replace(/^claude[- ]/i, '')
    .replace(/-tiered-/i, '-')
    .replace(/-\d{8}$/, '')
    .replace(/(\d)-(\d)(?=-|$)/g, '$1.$2')
    .replace(/\s*\(xhigh\)|-xhigh$/i, '-xh')
    .replace(/\s*\(high\)|-high$/i, '-hi')
    .replace(/\s*\(medium\)|-medium$/i, '-med')
    .replace(/\s*\(low\)|-low$/i, '-lo')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length > 12) {
    const noEffort = s.replace(/-(xh|hi|med|lo)$/, '');
    if (noEffort.length <= 12) {
      s = noEffort;
    } else {
      const first = s.split(/[- ]/)[0];
      s = first.length > 12 ? first.slice(0, 12) : first;
    }
  }
  return s || trimmed.slice(0, 12);
}

function fmtDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '';
  // Round before selecting unit so we never display "60.0s" or "1m60s" (PR #112)
  const roundedMs = Math.max(0, Math.round(ms));
  if (roundedMs < 1000) return `${roundedMs}ms`;
  const tenths = Math.round(roundedMs / 100);
  if (tenths < 600) return `${(tenths / 10).toFixed(1)}s`;
  const totalSec = Math.round(roundedMs / 1000);
  const m = Math.floor(totalSec / 60);
  const rs = totalSec % 60;
  return `${m}m${rs}s`;
}

function fmtAge(ts: number, now: number, lang: Lang): string {
  const diff = Math.max(0, Math.round((now - ts) / 1000));
  if (diff < 60) return `${diff}${lang === 'ru' ? 'с' : 's'}`;
  const m = Math.floor(diff / 60);
  if (m < 60) return `${m}${lang === 'ru' ? 'м' : 'm'}`;
  const h = Math.floor(m / 60);
  return `${h}${lang === 'ru' ? 'ч' : 'h'}`;
}

function fmtClock(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return '';
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function emptyCounts(): Record<StationId, number> {
  return {
    model: 0,
    you: 0,
    files: 0,
    shell: 0,
    network: 0,
    browser: 0,
    agents: 0,
    skills: 0,
    memory: 0,
    mcp: 0,
  };
}

function emptySnapshot(): Snapshot {
  return {
    now: Date.now(),
    conversationId: 'all',
    sessions: [],
    model: 'model',
    modelActive: false,
    activeSubagents: 0,
    counts: emptyCounts(),
    errors: emptyCounts(),
    turnErrors: emptyCounts(),
    active: [],
    route: [],
    rows: [],
    feed: [],
    context: null,
    totalEvents: 0,
    latestTs: 0,
    latestSeq: 0,
  };
}

// ---------- State ----------
let lang: Lang = 'en';
let selectedSessionId = 'all';
let snapshot: Snapshot = emptySnapshot();
let liveConnected = false;
let pollInFlight = false;
let lastSeenSeq = 0;
let initializedFeed = false;
let seenSwitchIds = new Set<string>();
let pulses: Pulse[] = [];
let answerWaveStart = 0;
let outStartByCall = new Map<string, number>();
let outStartByStation = new Map<StationId, number>();
let stationLastTouch = new Map<StationId, { ts: number; error: boolean }>();
let serverClockOffset = 0;
let lastRouteKey = '';
let cachedRouteEls: Array<{ path: SVGPathElement; leg: RouteLeg; isNewest: boolean }> = [];
let sessionsKey = '';
let filterErrorsOnly = false;
let filterStation: StationId | '' = '';
let feedSearchQuery = '';
let hoveredStation: StationId | '' = '';
let hoveredHub = false;
let reducedMotion = false;
let showTimeBar = true;
let showTokenDeltas = true;
let showCommandOutput = true;
let zoomIdx = 2; // 1.0 (100%)
let expandedIds = new Set<string>();
let runningDurEls = new Map<string, { el: HTMLElement; startedAt: number }>();
let showInfoPanel = true;
let lastInfoKey = '';
let lastStaticKey = '';
let lastStatsKey = '';
let lastTimeBarKey = '';
let lastAnomaliesKey = '';
let lastFeedKey = '';
let liveOldestEl: HTMLElement | null = null;
let rafId: number | null = null;
let lastTimerTickMs = 0;
let lastActivityPerf = 0;
let pollTimerId: number | null = null;
let hubBreathVisible = false;
let hubPulseVisible = false;
let answerWaveVisible = false;
let subOrbitVisible = false;
const timerArcVisible = new Map<StationId, boolean>();
const ringStyleState = new Map<StationId, string>();
let contextMode: 'full' | 'compact' = 'full';
let skin: 'default' | 'night-sky' | 'amber' | 'mono' = 'default';
let transparentBg = false;
let prefsHydrated = false;
let canUpdateModelContext = false;

function applyAppearance() {
  document.documentElement.setAttribute('data-skin', skin);
  document.documentElement.setAttribute('data-bg', transparentBg ? 'transparent' : 'solid');
}

function savePrefs(patch: Partial<LotMapPrefs>) {
  if (!liveConnected) return;
  void app
    .callServerTool({
      name: 'save_lot_map_prefs',
      arguments: { ...patch, conversationId: selectedSessionId || 'all' },
    })
    .then((res) => {
      if (res?.structuredContent) {
        ingestSnapshot(res.structuredContent as unknown as Snapshot, false);
      }
    })
    .catch(() => {
      // ignore
    });
}

// ---------- Build DOM ----------
const root = document.getElementById('root')!;
const appDiv = el('div', { class: 'app' });

// Toolbar
const toolbar = el('div', { class: 'toolbar' });
const brand = el('div', { class: 'brand' });
const statusDot = el('span', { class: 'status-dot' });
const brandLabel = el('span', {}, 'Lot Map');
brand.append(statusDot, brandLabel);

const sessionSelect = el('select', { 'aria-label': 'Session' });
const infoBtn = el('button', { type: 'button', class: 'active', title: 'Toggle info panel' }, I18N.en.infoBtn);
const langBtn = el('button', { type: 'button' }, 'EN');
const settingsBtn = el('button', { type: 'button', title: 'Settings', 'aria-label': 'Settings' }, '⚙');
const copySummaryBtn = el(
  'button',
  { type: 'button', title: I18N.en.copySummaryTitle, 'aria-label': I18N.en.copySummaryTitle },
  I18N.en.copySummary
);
const clearBtn = el('button', { type: 'button' }, I18N.en.clear);

function buildMarkdownSummary(): string {
  const lines: string[] = [];
  const isRu = lang === 'ru';
  lines.push(isRu ? '## Сводка сессии Lot Map' : '## Lot Map Session Summary');
  const orch = snapshot.orchestrator;
  if (orch?.enabled) {
    lines.push(
      `- **${I18N[lang].orch}:** ${I18N[lang].plan} \`${shortModel(orch.planner.model)}\` (${orch.planner.count}×) · ${I18N[lang].exec} \`${shortModel(orch.executor.model)}\` (${orch.executor.count}×)`
    );
  } else if (snapshot.model) {
    lines.push(`- **Model:** \`${shortModel(snapshot.model)}\``);
  }
  const ctx = snapshot.context;
  if (ctx && ctx.totalTokens > 0) {
    const pct = Math.round((ctx.ratio || 0) * 100);
    const cachePct =
      ctx.cacheHitRatio !== undefined ? Math.round(ctx.cacheHitRatio * 100) : null;
    const cachePart =
      cachePct !== null
        ? ` · ${I18N[lang].cacheHit} ${cachePct}% (${fmtTokens(ctx.cacheReadTokens || 0)})`
        : '';
    lines.push(
      `- **${isRu ? 'Контекст' : 'Context'}:** ${fmtTokens(ctx.totalTokens)} / ${fmtTokens(ctx.limitTokens)} (${pct}%)${cachePart}`
    );
  }
  const totalCalls = STATION_DEFS.reduce((acc, d) => acc + (snapshot.counts[d.id] || 0), 0);
  const totalErrs = STATION_DEFS.reduce((acc, d) => acc + (snapshot.errors[d.id] || 0), 0);
  const dur = snapshot.totalDurationMs ? fmtDuration(snapshot.totalDurationMs) : '';
  lines.push(
    `- **${isRu ? 'Итого' : 'Totals'}:** ${totalCalls} ${I18N[lang].calls}${totalErrs > 0 ? ` · ${totalErrs} ${I18N[lang].errShort}` : ''}${dur ? ` · ${dur}` : ''}`
  );
  const used = STATION_DEFS.filter((d) => (snapshot.counts[d.id] || 0) > 0);
  if (used.length > 0) {
    lines.push('');
    lines.push(
      isRu
        ? '| Станция | Вызовов | Ошибок | Время |'
        : '| Station | Calls | Errors | Time |'
    );
    lines.push('| :--- | ---: | ---: | ---: |');
    for (const d of used) {
      const c = snapshot.counts[d.id] || 0;
      const e = snapshot.errors[d.id] || 0;
      const tMs = snapshot.timeByStation?.[d.id];
      lines.push(`| ${d.label[lang]} | ${c} | ${e} | ${tMs ? fmtDuration(tMs) : '—'} |`);
    }
  }
  if (snapshot.anomalies?.errorStreak) {
    lines.push(
      `\n- ⚠ ${snapshot.anomalies.errorStreak.count} ${I18N[lang].errStreak} (${snapshot.anomalies.errorStreak.station}): ${snapshot.anomalies.errorStreak.errorText || snapshot.anomalies.errorStreak.target}`
    );
  }
  if (snapshot.anomalies?.loop) {
    lines.push(
      `- ↻ ${I18N[lang].loopWarn}: ${snapshot.anomalies.loop.stations.join(' ↔ ')} (${snapshot.anomalies.loop.count}×)`
    );
  }
  return lines.join('\n');
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

copySummaryBtn.addEventListener('click', async () => {
  const md = buildMarkdownSummary();
  const ok = await copyTextSafe(md);
  if (ok) {
    copySummaryBtn.textContent = I18N[lang].copySummaryDone;
    window.setTimeout(() => {
      copySummaryBtn.textContent = I18N[lang].copySummary;
    }, 1500);
  }
});

infoBtn.addEventListener('click', () => {
  const isNarrow = window.innerWidth <= 560;
  if (isNarrow) {
    const shown = appDiv.classList.toggle('show-info-narrow');
    infoBtn.classList.toggle('active', shown);
    if (shown) renderInfoPanel();
  } else {
    showInfoPanel = !showInfoPanel;
    appDiv.classList.toggle('hide-info', !showInfoPanel);
    infoBtn.classList.toggle('active', showInfoPanel);
    if (showInfoPanel) renderInfoPanel();
    savePrefs({ showInfoPanel });
  }
});

const settingsPopover = el('div', { class: 'settings-popover' });

const skinRow = el('div', { class: 'settings-row' });
const skinLabel = el('span', {}, I18N.en.skinLabel);
const skinSelect = el('select') as HTMLSelectElement;
for (const [val, text] of [
  ['default', 'Default'],
  ['night-sky', 'Night Sky'],
  ['amber', 'Amber'],
  ['mono', 'Mono'],
]) {
  skinSelect.appendChild(el('option', { value: val }, text));
}
skinRow.append(skinLabel, skinSelect);

const ctxRow = el('div', { class: 'settings-row' });
const ctxScaleLabel = el('span', {}, I18N.en.ctxScaleLabel);
const ctxScaleSelect = el('select') as HTMLSelectElement;
ctxScaleSelect.appendChild(el('option', { value: 'full' }, I18N.en.ctxFull));
ctxScaleSelect.appendChild(el('option', { value: 'compact' }, I18N.en.ctxCompact));
ctxRow.append(ctxScaleLabel, ctxScaleSelect);

const bgCheck = el('input', { type: 'checkbox' }) as HTMLInputElement;
const bgLabel = el('span', {}, I18N.en.transparentLabel);
const bgItem = el('label', { class: 'settings-item' });
bgItem.append(bgCheck, bgLabel);

const rmCheck = el('input', { type: 'checkbox' }) as HTMLInputElement;
const rmLabel = el('span', {}, I18N.en.reducedMotion);
const rmItem = el('label', { class: 'settings-item' });
rmItem.append(rmCheck, rmLabel);

const tbCheck = el('input', { type: 'checkbox' }) as HTMLInputElement;
tbCheck.checked = showTimeBar;
const tbLabel = el('span', {}, I18N.en.showTimeBar);
const tbItem = el('label', { class: 'settings-item' });
tbItem.append(tbCheck, tbLabel);

const tdCheck = el('input', { type: 'checkbox' }) as HTMLInputElement;
tdCheck.checked = showTokenDeltas;
const tdLabel = el('span', {}, I18N.en.showTokenDeltas);
const tdItem = el('label', { class: 'settings-item' });
tdItem.append(tdCheck, tdLabel);

const coCheck = el('input', { type: 'checkbox' }) as HTMLInputElement;
coCheck.checked = showCommandOutput;
const coLabel = el('span', {}, I18N.en.showCmdOut);
const coItem = el('label', { class: 'settings-item' });
coItem.append(coCheck, coLabel);
settingsPopover.append(skinRow, ctxRow, bgItem, rmItem, tbItem, tdItem, coItem);

coCheck.addEventListener('change', () => {
  showCommandOutput = coCheck.checked;
  renderFeed();
  savePrefs({ showCommandOutput });
});

skinSelect.addEventListener('change', () => {
  skin = skinSelect.value as typeof skin;
  applyAppearance();
  savePrefs({ skin });
});
ctxScaleSelect.addEventListener('change', () => {
  contextMode = ctxScaleSelect.value === 'compact' ? 'compact' : 'full';
  savePrefs({ contextMode });
});
bgCheck.addEventListener('change', () => {
  transparentBg = bgCheck.checked;
  applyAppearance();
  savePrefs({ transparentBg });
});

const legendBtn = el(
  'button',
  { type: 'button', title: I18N.en.legendTitle, 'aria-label': I18N.en.legendTitle },
  '?'
);
const legendPopover = el('div', { class: 'legend-popover' });

function renderLegend() {
  const isRu = lang === 'ru';
  legendPopover.innerHTML = '';
  const head = el('div', { class: 'legend-head' });
  head.append(el('span', {}, I18N[lang].legendTitle));
  const closeBtn = el('button', { type: 'button', class: 'open-file-btn', 'aria-label': 'Close' }, '✕');
  closeBtn.addEventListener('click', () => {
    legendPopover.classList.remove('open');
    legendBtn.classList.remove('active');
  });
  head.append(closeBtn);
  legendPopover.appendChild(head);

  const mkSection = (title: string) => {
    const sec = el('div');
    sec.appendChild(el('div', { class: 'legend-section-title' }, title));
    return sec;
  };
  const mkItem = (swatch: Node, text: string) => {
    const row = el('div', { class: 'legend-item' });
    row.append(swatch, el('span', {}, text));
    return row;
  };
  const dot = (bg: string, ring = false) =>
    el('span', {
      class: `legend-swatch${ring ? ' is-ring' : ''}`,
      style: ring ? `border-color:${bg}` : `background:${bg}`,
    });
  const badge = (label: string, bg: string) =>
    el('span', { class: 'legend-swatch is-badge', style: `background:${bg}` }, label);
  const glyph = (ch: string, color: string) =>
    el('span', { class: 'legend-swatch is-glyph', style: `color:${color}` }, ch);

  // 1. Hub & Context Ring
  const sHub = mkSection(isRu ? 'Центр и кольцо контекста' : 'Hub & Context Ring');
  const hubList = el('div', { class: 'legend-list' });
  hubList.append(
    mkItem(dot('#a78bfa'), isRu ? 'План (Orchestrator Plan) — планирует шаги' : 'Plan (Orchestrator) — planning steps'),
    mkItem(dot('#2dd4bf'), isRu ? 'Код (Orchestrator Exec) — выполняет план' : 'Exec (Orchestrator) — executing plan'),
    mkItem(dot('#38bdf8'), isRu ? 'Модель думает (активный шаг)' : 'Thinking (active model invocation)'),
    mkItem(dot('#10b981', true), isRu ? 'Контекст < 65% заполнения' : 'Context fill < 65%'),
    mkItem(dot('#f59e0b', true), isRu ? 'Контекст 65–85% заполнения' : 'Context fill 65–85%'),
    mkItem(dot('#ef4444', true), isRu ? 'Контекст > 85% (близко к лимиту)' : 'Context fill > 85% (near limit)')
  );
  sHub.appendChild(hubList);
  legendPopover.appendChild(sHub);

  // 2. Pulses & Badges
  const sPulse = mkSection(isRu ? 'Импульсы и бейджи' : 'Pulses & Badges');
  const pulseList = el('div', { class: 'legend-list' });
  pulseList.append(
    mkItem(glyph('↗', '#38bdf8'), isRu ? 'Исходящий вызов инструмента к станции' : 'Outgoing tool call to station'),
    mkItem(glyph('↙', '#10b981'), isRu ? 'Успешный возврат результата в модель' : 'Returning OK result to model'),
    mkItem(glyph('↙', '#ef4444'), isRu ? 'Возврат с ошибкой' : 'Returning error result'),
    mkItem(dot('#10b981', true), isRu ? 'Зелёная волна — ответ завершён (Stop)' : 'Answer wave — turn finished (Stop)'),
    mkItem(dot('#818cf8'), isRu ? 'Орбита точек — активные субагенты' : 'Orbiting dots — active subagents'),
    mkItem(dot('#06b6d4'), isRu ? 'Точки вокруг MCP — активные серверы' : 'Dots around MCP — live MCP servers'),
    mkItem(badge('×3', '#475569'), isRu ? 'Параллельные вызовы на станции' : 'Concurrent calls at station'),
    mkItem(badge('2', '#ef4444'), isRu ? 'Ошибки на станции в текущем ходе' : 'Errors at station this turn')
  );
  sPulse.appendChild(pulseList);
  legendPopover.appendChild(sPulse);

  // 3. Stations (10)
  const stationDesc: Record<StationId, { en: string; ru: string }> = {
    model: { en: 'LLM core & context', ru: 'Ядро модели и контекст' },
    you: { en: 'User, plan & turn', ru: 'Вы, план и ходы' },
    files: { en: 'Read / write / search', ru: 'Чтение, запись, поиск' },
    shell: { en: 'CLI & scripts', ru: 'Команды и скрипты' },
    network: { en: 'Web & HTTP calls', ru: 'Веб и HTTP-запросы' },
    browser: { en: 'Browser automation', ru: 'Браузер' },
    agents: { en: 'Subagents & msgs', ru: 'Субагенты и сообщения' },
    skills: { en: 'Skills & marketplace', ru: 'Скиллы и маркетплейс' },
    memory: { en: 'Transcripts & rules', ru: 'Логи и память' },
    mcp: { en: 'MCP tools & resources', ru: 'MCP-инструменты и ресурсы' },
  };
  const sSt = mkSection(isRu ? 'Станции (10)' : 'Stations (10)');
  const stGrid = el('div', { class: 'legend-stations' });
  for (const def of STATION_DEFS) {
    const desc = stationDesc[def.id]?.[lang] || '';
    stGrid.appendChild(mkItem(dot(def.color), `${def.label[lang]} — ${desc}`));
  }
  sSt.appendChild(stGrid);
  legendPopover.appendChild(sSt);

  // 4. Recent calls & Shortcuts
  const sFeed = mkSection(isRu ? 'Лента вызовов и клавиши' : 'Recent calls & Shortcuts');
  const feedListLeg = el('div', { class: 'legend-list' });
  feedListLeg.append(
    mkItem(dot('#38bdf8'), isRu ? 'Мигающая точка — выполняется сейчас' : 'Pulsing dot — currently running'),
    mkItem(glyph('◆', '#a78bfa'), isRu ? 'Смена модели / роли оркестратора' : 'Model or orchestrator switch'),
    mkItem(glyph('✓', '#10b981'), isRu ? 'Ход завершён с общим временем' : 'Turn completed with duration'),
    mkItem(badge('+4', '#334155'), isRu ? 'Свёрнутая группа вызовов на станции' : 'Folded same-station calls'),
    mkItem(glyph('~+', '#94a3b8'), isRu ? 'Общий прирост токенов на группу шагов' : 'Shared +Δtok across parallel calls')
  );
  const kbdRow = el('div', { class: 'legend-shortcuts', style: 'margin-top:5px' });
  const shortcuts: Array<[string, string]> = [
    ['/', isRu ? 'поиск' : 'search'],
    ['Esc', isRu ? 'сброс' : 'reset'],
    ['I', isRu ? 'инфо' : 'info'],
    ['?', isRu ? 'легенда' : 'legend'],
    ['+ / - / 0', isRu ? 'масштаб' : 'zoom'],
  ];
  for (const [k, label] of shortcuts) {
    const item = el('span', { class: 'legend-item', style: 'gap:3px' });
    item.append(el('kbd', { class: 'legend-kbd' }, k), el('span', {}, label));
    kbdRow.appendChild(item);
  }
  sFeed.append(feedListLeg, kbdRow);
  legendPopover.appendChild(sFeed);
}

legendBtn.addEventListener('click', (ev) => {
  ev.stopPropagation();
  settingsPopover.classList.remove('open');
  settingsBtn.classList.remove('active');
  const open = legendPopover.classList.toggle('open');
  legendBtn.classList.toggle('active', open);
  if (open) renderLegend();
});
legendPopover.addEventListener('click', (ev) => ev.stopPropagation());

settingsBtn.addEventListener('click', (ev) => {
  ev.stopPropagation();
  legendPopover.classList.remove('open');
  legendBtn.classList.remove('active');
  const open = settingsPopover.classList.toggle('open');
  settingsBtn.classList.toggle('active', open);
});
settingsPopover.addEventListener('click', (ev) => ev.stopPropagation());
document.addEventListener('click', () => {
  settingsPopover.classList.remove('open');
  settingsBtn.classList.remove('active');
  legendPopover.classList.remove('open');
  legendBtn.classList.remove('active');
});
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    settingsPopover.classList.remove('open');
    settingsBtn.classList.remove('active');
    legendPopover.classList.remove('open');
    legendBtn.classList.remove('active');
  }
});
rmCheck.addEventListener('change', () => {
  reducedMotion = rmCheck.checked;
  savePrefs({ reducedMotion });
});
tbCheck.addEventListener('change', () => {
  showTimeBar = tbCheck.checked;
  renderTimeBar();
  savePrefs({ showTimeBar });
});
tdCheck.addEventListener('change', () => {
  showTokenDeltas = tdCheck.checked;
  renderStaticMap();
  renderFeed();
  savePrefs({ showTokenDeltas });
});

toolbar.append(brand, sessionSelect, infoBtn, langBtn, legendBtn, settingsBtn, copySummaryBtn, clearBtn, settingsPopover, legendPopover);

// Map card + Zoom controls
const mapCard = el('div', { class: 'map-card' });
const zoomControls = el('div', { class: 'zoom-controls' });
const zoomOutBtn = el('button', { type: 'button', class: 'zoom-btn', title: 'Zoom out' }, '−');
const zoomPctBtn = el('button', { type: 'button', class: 'zoom-btn zoom-pct', title: 'Reset zoom' }, '100%');
const zoomInBtn = el('button', { type: 'button', class: 'zoom-btn', title: 'Zoom in' }, '+');
zoomControls.append(zoomOutBtn, zoomPctBtn, zoomInBtn);

const svg = svgEl('svg', {
  id: 'lot-svg',
  viewBox: '0 0 460 396',
  role: 'img',
  'aria-label': 'Lot Map activity graph',
});

function applyZoom() {
  const z = ZOOM_LEVELS[zoomIdx] || 1.0;
  zoomPctBtn.textContent = `${Math.round(z * 100)}%`;
  svg.style.maxWidth = `${Math.round(576 * z)}px`;
  svg.style.maxHeight = z === 1.0 ? 'min(55vh, 432px)' : `${Math.round(432 * z)}px`;
}

zoomOutBtn.addEventListener('click', () => {
  zoomIdx = Math.max(0, zoomIdx - 1);
  applyZoom();
  savePrefs({ zoomIdx });
});
zoomInBtn.addEventListener('click', () => {
  zoomIdx = Math.min(ZOOM_LEVELS.length - 1, zoomIdx + 1);
  applyZoom();
  savePrefs({ zoomIdx });
});
zoomPctBtn.addEventListener('click', () => {
  zoomIdx = 2;
  applyZoom();
  savePrefs({ zoomIdx });
});

// Layers
const layerBase = svgEl('g');
const layerRoute = svgEl('g');
const layerSpokes = svgEl('g');
const layerPulses = svgEl('g');
const layerTimers = svgEl('g');
const layerNodes = svgEl('g');
const layerHub = svgEl('g');
const layerCallouts = svgEl('g');
svg.append(
  layerBase,
  layerRoute,
  layerSpokes,
  layerPulses,
  layerTimers,
  layerNodes,
  layerHub,
  layerCallouts
);

// Outer compass ring + answer wave
layerBase.appendChild(
  svgEl('circle', {
    cx: CX,
    cy: CY,
    r: RING_R,
    fill: 'none',
    stroke: 'var(--border-subtle)',
    'stroke-width': 1,
    'stroke-dasharray': '2 5',
  })
);
layerBase.appendChild(
  svgEl('circle', {
    cx: CX,
    cy: CY,
    r: RING_R * 0.56,
    fill: 'none',
    stroke: 'var(--border-subtle)',
    'stroke-width': 0.75,
    opacity: 0.65,
  })
);
const answerWaveEl = svgEl('circle', {
  cx: CX,
  cy: CY,
  r: HUB_R,
  fill: 'none',
  stroke: '#10b981',
  'stroke-width': 2.2,
  opacity: 0,
});
layerBase.appendChild(answerWaveEl);

// Pre-allocated SVG pool for pulses
const pulsePool: PulseSlot[] = [];
for (let i = 0; i < PULSE_POOL_SIZE; i++) {
  const group = svgEl('g', { display: 'none' });
  const tail = svgEl('line', {
    'stroke-width': 2.6,
    'stroke-linecap': 'round',
  });
  const halo = svgEl('circle', {
    r: 8,
    opacity: 0.24,
  });
  const core = svgEl('circle', {
    r: 4.2,
  });
  group.append(tail, halo, core);
  layerPulses.appendChild(group);
  pulsePool.push({ group, tail, halo, core, visible: false });
}

// Spokes & Station Node elements with crisp custom icons + turn error badge + ×N concurrency badge
const spokeEls = new Map<StationId, SVGLineElement>();
const nodeGroups = new Map<
  StationId,
  {
    ring: SVGCircleElement;
    icon: SVGPathElement;
    label: SVGTextElement;
    count: SVGTextElement;
    errBadge: SVGGElement;
    errBadgeText: SVGTextElement;
    concBadge: SVGGElement;
    concBadgeText: SVGTextElement;
    pos: { x: number; y: number; angleRad: number };
    def: StationDef;
  }
>();
const timerEls = new Map<StationId, { inner: SVGCircleElement; outer: SVGCircleElement }>();
const calloutSlots = new Map<StationId, CalloutSlot>();

const INNER_TIMER_C = 2 * Math.PI * INNER_TIMER_R;
const OUTER_TIMER_C = 2 * Math.PI * OUTER_TIMER_R;

for (const st of OUTER_STATIONS) {
  const pos = stationPos(st.id);
  const spoke = svgEl('line', {
    class: 'spoke-line',
    x1: CX,
    y1: CY,
    x2: pos.x,
    y2: pos.y,
    stroke: 'var(--border)',
    'stroke-width': 1.1,
    'stroke-linecap': 'round',
    opacity: 0.45,
  });
  layerSpokes.appendChild(spoke);
  spokeEls.set(st.id, spoke);

  const innerArc = svgEl('circle', {
    cx: pos.x,
    cy: pos.y,
    r: INNER_TIMER_R,
    fill: 'none',
    stroke: st.color,
    'stroke-width': 1.7,
    'stroke-linecap': 'round',
    'stroke-dasharray': `${INNER_TIMER_C} ${INNER_TIMER_C}`,
    'stroke-dashoffset': INNER_TIMER_C,
    transform: `rotate(-90 ${pos.x} ${pos.y})`,
    opacity: 0,
  });
  const outerArc = svgEl('circle', {
    cx: pos.x,
    cy: pos.y,
    r: OUTER_TIMER_R,
    fill: 'none',
    stroke: st.color,
    'stroke-width': 1.2,
    'stroke-linecap': 'round',
    'stroke-dasharray': `${OUTER_TIMER_C} ${OUTER_TIMER_C}`,
    'stroke-dashoffset': OUTER_TIMER_C,
    transform: `rotate(-90 ${pos.x} ${pos.y})`,
    opacity: 0,
  });
  layerTimers.append(innerArc, outerArc);
  timerEls.set(st.id, { inner: innerArc, outer: outerArc });

  const ring = svgEl('circle', {
    cx: pos.x,
    cy: pos.y,
    r: NODE_R,
    fill: 'var(--bg)',
    stroke: 'var(--border)',
    'stroke-width': 1.4,
  });

  const icon = svgEl('path', {
    d: STATION_ICON_PATHS[st.id],
    transform: `translate(${pos.x.toFixed(1)} ${pos.y.toFixed(1)})`,
    fill: 'none',
    stroke: st.color,
    'stroke-width': 1.4,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    opacity: 0.55,
  });

  // Top-right red error dot (current turn errors)
  const errBadge = svgEl('g', {
    transform: `translate(${(pos.x + 11.5).toFixed(1)} ${(pos.y - 11.5).toFixed(1)})`,
    display: 'none',
  });
  errBadge.appendChild(svgEl('circle', { r: 6, fill: '#ef4444', stroke: 'var(--bg)', 'stroke-width': 1.2 }));
  const errBadgeText = svgEl('text', {
    y: 2.8,
    'text-anchor': 'middle',
    fill: '#ffffff',
    'font-size': 7.5,
    'font-weight': 700,
    'font-family': 'var(--mono)',
  });
  errBadge.appendChild(errBadgeText);

  // Top-left ×N concurrency badge (active > 1)
  const concBadge = svgEl('g', {
    transform: `translate(${(pos.x - 12).toFixed(1)} ${(pos.y - 11.5).toFixed(1)})`,
    display: 'none',
  });
  concBadge.appendChild(
    svgEl('rect', {
      x: -8.5,
      y: -5.5,
      width: 17,
      height: 11,
      rx: 5.5,
      fill: st.color,
      stroke: 'var(--bg)',
      'stroke-width': 1.1,
    })
  );
  const concBadgeText = svgEl('text', {
    y: 2.7,
    'text-anchor': 'middle',
    fill: '#0f172a',
    'font-size': 7.2,
    'font-weight': 700,
    'font-family': 'var(--mono)',
  });
  concBadge.appendChild(concBadgeText);

  // Label & count + tokens outside the ring
  const labelDist = RING_R + 27;
  const lx = CX + Math.cos(pos.angleRad) * labelDist;
  const ly = CY + Math.sin(pos.angleRad) * labelDist;
  const cosA = Math.cos(pos.angleRad);
  const sinA = Math.sin(pos.angleRad);
  let anchor = 'middle';
  if (cosA > 0.35) anchor = 'start';
  else if (cosA < -0.35) anchor = 'end';
  const lyOffset = sinA > 0.65 ? 5 : sinA < -0.65 ? -2 : 0;

  const label = svgEl('text', {
    x: lx,
    y: ly + lyOffset,
    'text-anchor': anchor,
    fill: 'var(--fg-muted)',
    'font-size': 11,
    'font-weight': 500,
    'font-family': 'var(--font)',
  });
  label.textContent = st.label[lang];

  const count = svgEl('text', {
    x: lx,
    y: ly + lyOffset + 12,
    'text-anchor': anchor,
    fill: 'var(--fg-subtle)',
    'font-size': 9.2,
    'font-family': 'var(--mono)',
  });

  const hit = svgEl('circle', {
    class: 'node-hit',
    cx: pos.x,
    cy: pos.y,
    r: 21,
    fill: 'transparent',
  });
  hit.addEventListener('mouseenter', () => {
    hoveredHub = false;
    hoveredStation = st.id;
    renderTooltip(st.id);
  });
  hit.addEventListener('mouseleave', () => {
    if (hoveredStation === st.id) {
      hoveredStation = '';
      if (!hoveredHub) tooltipEl.style.display = 'none';
    }
  });
  hit.addEventListener('click', () => {
    filterStation = filterStation === st.id ? '' : st.id;
    renderStaticMap();
    renderFeed();
    ensureAnimating();
  });

  layerNodes.append(ring, icon, errBadge, concBadge, label, count, hit);
  nodeGroups.set(st.id, { ring, icon, label, count, errBadge, errBadgeText, concBadge, concBadgeText, pos, def: st });

  // Live callout pill along spoke (~60% from center)
  const midR = RING_R * 0.6;
  const cxPill = CX + Math.cos(pos.angleRad) * midR;
  let cyPill = CY + Math.sin(pos.angleRad) * midR;
  if (Math.abs(Math.sin(pos.angleRad)) < 0.25) cyPill -= 15;
  const cGroup = svgEl('g', {
    transform: `translate(${cxPill.toFixed(1)} ${cyPill.toFixed(1)})`,
    display: 'none',
    opacity: 0,
    'pointer-events': 'none',
  });
  const cBg = svgEl('rect', {
    x: -40,
    y: -8.5,
    width: 80,
    height: 17,
    rx: 8.5,
    fill: 'var(--bg)',
    stroke: st.color,
    'stroke-width': 1,
    opacity: 0.94,
  });
  const cText = svgEl('text', {
    x: 0,
    y: 3,
    'text-anchor': 'middle',
    fill: 'var(--fg)',
    'font-size': 8.4,
    'font-family': 'var(--mono)',
  });
  cGroup.append(cBg, cText);
  layerCallouts.appendChild(cGroup);
  calloutSlots.set(st.id, {
    group: cGroup,
    bg: cBg,
    text: cText,
    activeText: '',
    error: false,
    shownAt: 0,
    holdUntil: 0,
    fadeMs: 1400,
  });
}

// Multi-dot orbit around Agents station (up to 6 active subagents)
const agentsPos = stationPos('agents');
const subOrbitRing = svgEl('circle', {
  cx: agentsPos.x,
  cy: agentsPos.y,
  r: 20,
  fill: 'none',
  stroke: '#818cf8',
  'stroke-width': 1,
  'stroke-dasharray': '2 4',
  opacity: 0,
});
layerTimers.appendChild(subOrbitRing);
const subOrbitDots: SVGCircleElement[] = [];
for (let i = 0; i < MAX_ORBIT_DOTS; i++) {
  const dot = svgEl('circle', {
    cx: agentsPos.x + 20,
    cy: agentsPos.y,
    r: 2.8,
    fill: '#818cf8',
    opacity: 0,
  });
  layerTimers.appendChild(dot);
  subOrbitDots.push(dot);
}

// 4 tiny MCP indicator dots around MCP station node
const mcpPos = stationPos('mcp');
const mcpNodeDots: SVGCircleElement[] = [];
for (let i = 0; i < 4; i++) {
  const a = (-135 + i * 28) * (Math.PI / 180);
  const dot = svgEl('circle', {
    cx: (mcpPos.x + Math.cos(a) * 18.5).toFixed(1),
    cy: (mcpPos.y + Math.sin(a) * 18.5).toFixed(1),
    r: 2.2,
    fill: '#06b6d4',
    opacity: 0,
  });
  layerTimers.appendChild(dot);
  mcpNodeDots.push(dot);
}

// Central hub (Model / Dual-Core Orchestrator + Context Ring + Breathing Ring)
const CTX_C = 2 * Math.PI * CTX_R;
const hubBreathRing = svgEl('circle', {
  cx: CX,
  cy: CY,
  r: CTX_R + 6,
  fill: 'none',
  stroke: '#38bdf8',
  'stroke-width': 1.5,
  opacity: 0,
});
const hubPulseRing = svgEl('circle', {
  cx: CX,
  cy: CY,
  r: HUB_R + 2,
  fill: 'none',
  stroke: '#38bdf8',
  'stroke-width': 1.8,
  opacity: 0,
});
const ctxTrack = svgEl('circle', {
  cx: CX,
  cy: CY,
  r: CTX_R,
  fill: 'none',
  stroke: 'var(--border)',
  'stroke-width': 3.5,
  opacity: 0.45,
});
const ctxArc = svgEl('circle', {
  class: 'ctx-arc',
  cx: CX,
  cy: CY,
  r: CTX_R,
  fill: 'none',
  stroke: 'var(--accent)',
  'stroke-width': 3.5,
  'stroke-linecap': 'round',
  'stroke-dasharray': `${CTX_C} ${CTX_C}`,
  'stroke-dashoffset': CTX_C,
  transform: `rotate(-90 ${CX} ${CY})`,
});
const hubCircle = svgEl('circle', {
  cx: CX,
  cy: CY,
  r: HUB_R,
  fill: 'var(--bg)',
  stroke: 'var(--border)',
  'stroke-width': 1.5,
});

// Single-model content group
const singleHubGroup = svgEl('g');
const hubModelText = svgEl('text', {
  x: CX,
  y: CY - 4,
  'text-anchor': 'middle',
  fill: 'var(--fg)',
  'font-size': 10.5,
  'font-weight': 600,
  'font-family': 'var(--mono)',
});
hubModelText.textContent = 'model';
const hubCtxText = svgEl('text', {
  x: CX,
  y: CY + 10,
  'text-anchor': 'middle',
  fill: 'var(--fg-subtle)',
  'font-size': 9,
  'font-family': 'var(--mono)',
});
const hubCountText = svgEl('text', {
  x: CX,
  y: CY + 22,
  'text-anchor': 'middle',
  fill: 'var(--fg-subtle)',
  'font-size': 8.5,
  'font-family': 'var(--mono)',
});
singleHubGroup.append(hubModelText, hubCtxText, hubCountText);

// Dual-core Orchestrator content group
const dualHubGroup = svgEl('g', { display: 'none' });
const dualDivider = svgEl('line', {
  x1: CX - HUB_R + 10,
  y1: CY,
  x2: CX + HUB_R - 10,
  y2: CY,
  stroke: 'var(--border)',
  'stroke-width': 0.9,
  opacity: 0.7,
});
const planGroup = svgEl('g', { class: 'hub-role' });
const planDot = svgEl('circle', { cx: CX - 18, cy: CY - 19, r: 2.8, fill: PLAN_COLOR });
const planTag = svgEl('text', {
  x: CX - 12,
  y: CY - 16,
  'text-anchor': 'start',
  fill: PLAN_COLOR,
  'font-size': 8.5,
  'font-weight': 600,
  'font-family': 'var(--font)',
});
planTag.textContent = I18N.en.plan;
const planModelText = svgEl('text', {
  x: CX,
  y: CY - 5,
  'text-anchor': 'middle',
  fill: 'var(--fg)',
  'font-size': 9.2,
  'font-weight': 600,
  'font-family': 'var(--mono)',
});
planGroup.append(planDot, planTag, planModelText);

const execGroup = svgEl('g', { class: 'hub-role' });
const execDot = svgEl('circle', { cx: CX - 18, cy: CY + 10, r: 2.8, fill: EXEC_COLOR });
const execTag = svgEl('text', {
  x: CX - 12,
  y: CY + 13,
  'text-anchor': 'start',
  fill: EXEC_COLOR,
  'font-size': 8.5,
  'font-weight': 600,
  'font-family': 'var(--font)',
});
execTag.textContent = I18N.en.exec;
const execModelText = svgEl('text', {
  x: CX,
  y: CY + 24,
  'text-anchor': 'middle',
  fill: 'var(--fg)',
  'font-size': 9.2,
  'font-weight': 600,
  'font-family': 'var(--mono)',
});
execGroup.append(execDot, execTag, execModelText);

const dualCtxText = svgEl('text', {
  x: CX,
  y: CY + CTX_R + 12,
  'text-anchor': 'middle',
  fill: 'var(--fg-subtle)',
  'font-size': 8.8,
  'font-family': 'var(--mono)',
});
dualHubGroup.append(dualDivider, planGroup, execGroup, dualCtxText);

const hubHit = svgEl('circle', {
  class: 'node-hit',
  cx: CX,
  cy: CY,
  r: CTX_R,
  fill: 'transparent',
});
hubHit.addEventListener('mouseenter', () => {
  hoveredHub = true;
  hoveredStation = '';
  renderHubTooltip();
});
hubHit.addEventListener('mouseleave', () => {
  hoveredHub = false;
  if (!hoveredStation) tooltipEl.style.display = 'none';
});

layerHub.append(
  hubBreathRing,
  hubPulseRing,
  ctxTrack,
  ctxArc,
  hubCircle,
  singleHubGroup,
  dualHubGroup,
  hubHit
);

const tooltipEl = el('div', { class: 'station-tooltip' });
mapCard.append(zoomControls, svg, tooltipEl);

// High-signal operational status strip (replaces old uninformative "ORCH · Plan 33 events")
const statsStrip = el('div', { class: 'stats-strip' });
const statsLeft = el('span');
const statsRight = el('span');
statsStrip.append(statsLeft, statsRight);

// Time breakdown bar
const timeBarWrap = el('div', { class: 'time-bar-wrap' });
const timeBar = el('div', { class: 'time-bar' });
const timeLegend = el('div', { class: 'time-legend' });
timeBarWrap.append(timeBar, timeLegend);

// Anomaly alerts
const anomalyBar = el('div', { class: 'anomaly-bar' });

// Recent calls feed
const feedCard = el('div', { class: 'feed' });
const feedHeader = el('div', { class: 'feed-header' });
const feedHeaderLeft = el('div', { class: 'feed-header-left' });
const feedHeaderRight = el('div', { class: 'feed-header-right' });
const feedTitle = el('span', {}, I18N.en.recent);
const stationFilterPill = el('button', {
  type: 'button',
  class: 'filter-pill station-active',
  style: 'display:none',
});
stationFilterPill.addEventListener('click', () => {
  filterStation = '';
  renderStaticMap();
  renderFeed();
  ensureAnimating();
});
const errorFilterPill = el('button', {
  type: 'button',
  class: 'filter-pill is-err',
  style: 'display:none',
});
errorFilterPill.addEventListener('click', () => {
  filterErrorsOnly = !filterErrorsOnly;
  renderFeed();
});
const sendDiagBtn = el('button', {
  type: 'button',
  class: 'filter-pill',
  style: 'display:none',
}, I18N.en.sendDiag);
sendDiagBtn.addEventListener('click', async () => {
  if (!canUpdateModelContext) return;
  const errItems = (snapshot.rows || [])
    .filter((r): r is LogicalCallRow => r.kind === 'call' && r.error)
    .slice(-5);
  const lines = [
    `Lot Map session summary (${snapshot.context ? `${fmtTokens(snapshot.context.totalTokens)}/${fmtTokens(snapshot.context.limitTokens)} ctx` : 'no ctx'}):`,
  ];
  if (snapshot.anomalies?.errorStreak) {
    lines.push(`- Error streak: ${snapshot.anomalies.errorStreak.count} in a row on ${snapshot.anomalies.errorStreak.station} (${snapshot.anomalies.errorStreak.errorText || snapshot.anomalies.errorStreak.target})`);
  }
  if (snapshot.anomalies?.loop) {
    lines.push(`- Loop: ${snapshot.anomalies.loop.stations.join(' <-> ')} (${snapshot.anomalies.loop.count}x)`);
  }
  for (const e of errItems) {
    lines.push(`- [${e.station}] ${e.target}: ${e.errorText || 'error'}`);
  }
  try {
    await app.updateModelContext({
      content: [
        {
          type: 'text',
          text: lines.join('\n'),
          _meta: { 'com.google.antigravity/ui': { label: 'Lot Map diagnostics' } },
        },
      ],
    });
    sendDiagBtn.textContent = I18N[lang].sendDiagDone;
    window.setTimeout(() => {
      sendDiagBtn.textContent = I18N[lang].sendDiag;
    }, 1500);
  } catch {
    // ignore
  }
});
const feedSearchInput = el('input', {
  type: 'search',
  class: 'feed-search',
  placeholder: I18N.en.feedSearchPlaceholder,
  'aria-label': I18N.en.feedSearchPlaceholder,
}) as HTMLInputElement;
feedSearchInput.addEventListener('input', () => {
  feedSearchQuery = feedSearchInput.value.trim().toLowerCase();
  renderFeed();
});
const feedCount = el('span', {}, '0');
feedHeaderLeft.append(feedTitle, stationFilterPill);
feedHeaderRight.append(feedSearchInput, sendDiagBtn, errorFilterPill, feedCount);
feedHeader.append(feedHeaderLeft, feedHeaderRight);
const feedList = el('div', { class: 'feed-list' });
feedCard.append(feedHeader, feedList);

// Second column right next to the map (Models, Skills/MCP, Plugins, Hooks)
const topSplit = el('div', { class: 'top-split' });
const infoCol = el('div', { class: 'col-info' });
topSplit.append(mapCard, infoCol);

appDiv.append(toolbar, topSplit, statsStrip, timeBarWrap, anomalyBar, feedCard);
root.appendChild(appDiv);

// ---------- Visual helpers ----------
function clearVisualState() {
  pulses = [];
  answerWaveStart = 0;
  outStartByCall.clear();
  outStartByStation.clear();
  stationLastTouch.clear();
  seenSwitchIds.clear();
  expandedIds.clear();
  lastSeenSeq = 0;
  initializedFeed = false;
  lastRouteKey = '';
  lastStaticKey = '';
  lastStatsKey = '';
  lastTimeBarKey = '';
  lastAnomaliesKey = '';
  lastFeedKey = '';
  lastInfoKey = '';
  liveOldestEl = null;
  cachedRouteEls = [];
  layerRoute.innerHTML = '';
  answerWaveEl.setAttribute('opacity', '0');
  answerWaveVisible = false;
  for (const slot of calloutSlots.values()) {
    slot.holdUntil = 0;
    slot.group.setAttribute('display', 'none');
  }
  ensureAnimating();
}

function truncatePill(text: string, maxLen = 22): string {
  if (text.length <= maxLen) return text;
  return text.slice(0, maxLen - 1) + '…';
}

function formatCallout(item: FeedItem): string {
  const def = STATION_MAP.get(item.station);
  const label = item.target || def?.label[lang] || '';
  if (item.error) {
    return truncatePill(`✕ ${item.errorText || label || 'error'}`, 24);
  }
  const verb = item.verb && item.verb !== label ? `${item.verb} ` : '';
  if (item.phase === 'end') {
    const dur = item.durationMs !== null ? ` · ${fmtDuration(item.durationMs)}` : '';
    return truncatePill(`← ${label}${dur}`, 22);
  }
  if (item.phase === 'start') {
    return truncatePill(`→ ${verb}${label}`, 22);
  }
  return truncatePill(`· ${verb}${label}`, 22);
}

function showCallout(station: StationId, text: string, error: boolean, perfNow: number) {
  const slot = calloutSlots.get(station);
  const def = STATION_MAP.get(station);
  if (!slot || !def || !text) return;
  slot.activeText = text;
  slot.error = error;
  slot.shownAt = perfNow;
  slot.holdUntil = perfNow + (error ? 2600 : 1200);
  slot.fadeMs = error ? 1800 : 1100;
  slot.text.textContent = text;
  slot.text.setAttribute('fill', error ? '#ef4444' : 'var(--fg)');
  slot.bg.setAttribute('stroke', error ? '#ef4444' : def.color);
  const w = Math.max(46, Math.min(148, text.length * 5.2 + 16));
  slot.bg.setAttribute('x', (-w / 2).toFixed(1));
  slot.bg.setAttribute('width', w.toFixed(1));
  slot.group.setAttribute('display', 'inline');
  slot.group.setAttribute('opacity', '1');
}

function renderTooltip(id: StationId) {
  const def = STATION_MAP.get(id);
  const ng = nodeGroups.get(id);
  if (!def || !ng) {
    tooltipEl.style.display = 'none';
    return;
  }
  const counts = snapshot.counts || emptyCounts();
  const errors = snapshot.errors || emptyCounts();
  const c = counts[id] || 0;
  const err = errors[id] || 0;
  const tok = snapshot.tokensByStation?.[id] || 0;
  const recent = (snapshot.stationRecent && snapshot.stationRecent[id]) || [];
  const active = (snapshot.active || []).find((a) => a.station === id);

  tooltipEl.innerHTML = '';
  const head = el('div', { class: 'tt-head' });
  head.append(el('span', { style: `color:${def.color}` }, def.label[lang]));
  const cnt = el('span', { class: 'tt-counts' });
  cnt.append(document.createTextNode(`${c}${tok > 0 ? ` · +${fmtTokens(tok)}` : ''}`));
  if (err > 0) {
    cnt.append(document.createTextNode(' · '), el('span', { class: 'tt-err-cnt' }, `${err}!`));
  }
  head.append(cnt);
  tooltipEl.append(head);

  if (active) {
    const verb = active.verb && active.verb !== active.target ? `${active.verb} ` : '';
    tooltipEl.append(el('div', { class: 'tt-active' }, `● ${I18N[lang].running}: ${verb}${active.target}`));
  }

  if (recent.length === 0 && !active) {
    tooltipEl.append(el('div', { class: 'tt-empty' }, I18N[lang].empty));
  } else {
    for (const r of recent.slice().reverse()) {
      const row = el('div', { class: `tt-row${r.error ? ' is-err' : ''}` });
      const top = el('div', { class: 'tt-row-top' });
      const verb = r.verb && r.verb !== r.target ? `${r.verb} ` : '';
      top.append(
        el('span', { class: 'tt-row-target' }, `${r.error ? '✕ ' : ''}${verb}${r.target}`),
        el('span', {}, r.error ? 'ERR' : fmtDuration(r.durationMs))
      );
      row.append(top);
      if (r.error && r.errorText) {
        row.append(el('div', { class: 'tt-row-err' }, r.errorText));
      }
      tooltipEl.append(row);
    }
  }

  const cardRect = mapCard.getBoundingClientRect();
  const svgRect = svg.getBoundingClientRect();
  const sx = svgRect.width / 460;
  const sy = svgRect.height / 396;
  const px = svgRect.left - cardRect.left + ng.pos.x * sx;
  const py = svgRect.top - cardRect.top + ng.pos.y * sy;
  const placeLeft = ng.pos.x > CX + 20;
  const placeAbove = ng.pos.y > CY + 40;
  tooltipEl.style.left = placeLeft
    ? `${Math.max(8, px - 196)}px`
    : `${Math.min(cardRect.width - 190, px + 16)}px`;
  tooltipEl.style.top = placeAbove ? `${Math.max(8, py - 84)}px` : `${Math.max(8, py - 10)}px`;
  tooltipEl.style.display = 'block';
}

function renderHubTooltip() {
  const t = I18N[lang];
  tooltipEl.innerHTML = '';
  const head = el('div', { class: 'tt-head' });
  const orch = snapshot.orchestrator && snapshot.orchestrator.enabled ? snapshot.orchestrator : null;
  head.append(
    el('span', { style: 'color:var(--accent)' }, orch ? t.orch : shortModel(snapshot.model)),
    el('span', { class: 'tt-counts' }, fmtDuration(snapshot.timeByStation?.model || 0))
  );
  tooltipEl.append(head);

  if (snapshot.context && snapshot.context.totalTokens > 0) {
    const c = snapshot.context;
    const hitPct = Math.round((c.cacheHitRatio || 0) * 100);
    const r1 = el('div', { class: 'tt-row-top' });
    r1.append(
      el('span', {}, `${t.input}: ${fmtTokens(c.inputTokens)} · ${t.cacheHit}: ${hitPct}%`),
      el('span', {}, `${t.output}: ${fmtTokens(c.outputTokens)}`)
    );
    tooltipEl.append(r1);
    const r2 = el('div', { class: 'tt-row-top' });
    r2.append(
      el('span', {}, t.context),
      el('span', {}, `${fmtTokens(c.totalTokens)} / ${fmtTokens(c.limitTokens)}`)
    );
    tooltipEl.append(r2);
  }

  if (orch) {
    const pr = el('div', { class: 'tt-row-top', style: `margin-top:4px;color:${PLAN_COLOR}` });
    pr.append(
      el('span', {}, `${t.plan}: ${shortModel(orch.planner.model)} (${orch.planner.count}×)`),
      el('span', {}, fmtDuration(orch.planner.durationMs || 0))
    );
    const er = el('div', { class: 'tt-row-top', style: `color:${EXEC_COLOR}` });
    er.append(
      el('span', {}, `${t.exec}: ${shortModel(orch.executor.model)} (${orch.executor.count}×)`),
      el('span', {}, fmtDuration(orch.executor.durationMs || 0))
    );
    tooltipEl.append(pr, er);
  }

  const cardRect = mapCard.getBoundingClientRect();
  tooltipEl.style.left = `${Math.max(8, (cardRect.width - 210) / 2)}px`;
  tooltipEl.style.top = '10px';
  tooltipEl.style.display = 'block';
}

function renderTimeBar() {
  if (!showTimeBar) {
    if (lastTimeBarKey !== 'hidden') {
      lastTimeBarKey = 'hidden';
      timeBarWrap.classList.remove('visible');
    }
    return;
  }
  const tbs = snapshot.timeByStation || {};
  const entries = STATION_DEFS.map((st) => ({
    st,
    ms: Number(tbs[st.id]) || 0,
  })).filter((e) => e.ms > 0);
  const total = entries.reduce((sum, e) => sum + e.ms, 0);
  if (total < 100) {
    if (lastTimeBarKey !== 'empty') {
      lastTimeBarKey = 'empty';
      timeBarWrap.classList.remove('visible');
    }
    return;
  }
  entries.sort((a, b) => b.ms - a.ms);
  const nextKey = `${lang}|${entries.map((e) => `${e.st.id}:${Math.round(e.ms / 100)}`).join(',')}`;
  if (nextKey === lastTimeBarKey) return;
  lastTimeBarKey = nextKey;
  timeBar.innerHTML = '';
  for (const e of entries) {
    const pct = Math.max(1.5, (e.ms / total) * 100);
    timeBar.appendChild(
      el('div', {
        class: 'time-seg',
        style: `width:${pct.toFixed(1)}%;background:${e.st.color}`,
        title: `${e.st.label[lang]}: ${fmtDuration(e.ms)} (${Math.round((e.ms / total) * 100)}%)`,
      })
    );
  }
  timeLegend.innerHTML = '';
  for (const e of entries.slice(0, 4)) {
    const item = el('span', { class: 'time-leg-item' });
    item.append(
      el('span', { class: 'time-leg-dot', style: `background:${e.st.color}` }),
      document.createTextNode(
        `${e.st.label[lang]} ${fmtDuration(e.ms)} (${Math.round((e.ms / total) * 100)}%)`
      )
    );
    timeLegend.appendChild(item);
  }
  timeBarWrap.classList.add('visible');
}

function renderAnomalies() {
  const anom = snapshot.anomalies;
  const nextKey = `${lang}|${anom?.errorStreak ? `${anom.errorStreak.count}:${anom.errorStreak.station}:${anom.errorStreak.errorText || ''}` : ''}|${anom?.loop ? `${anom.loop.stations.join(',')}:${anom.loop.target}:${anom.loop.count}` : ''}`;
  if (nextKey === lastAnomaliesKey) return;
  lastAnomaliesKey = nextKey;
  anomalyBar.innerHTML = '';
  let hasAny = false;
  if (anom?.errorStreak) {
    hasAny = true;
    const stName = STATION_MAP.get(anom.errorStreak.station)?.label[lang] || anom.errorStreak.station;
    const reason = anom.errorStreak.errorText || anom.errorStreak.target || '';
    const text = `⚠ ${anom.errorStreak.count} ${I18N[lang].errStreak} (${stName})${reason ? ': ' + reason : ''}`;
    const btn = el('button', { type: 'button', class: 'anomaly-pill is-err', title: text }, text);
    btn.addEventListener('click', () => {
      filterErrorsOnly = true;
      renderFeed();
    });
    anomalyBar.appendChild(btn);
  }
  if (anom?.loop) {
    hasAny = true;
    const names = anom.loop.stations
      .map((s) => STATION_MAP.get(s)?.label[lang] || s)
      .join(' ↔ ');
    const target = anom.loop.target ? ` (${anom.loop.target})` : '';
    const text = `↻ ${I18N[lang].loopWarn}: ${names}${target} · ${anom.loop.count}×`;
    anomalyBar.appendChild(el('div', { class: 'anomaly-pill is-loop', title: text }, text));
  }
  anomalyBar.classList.toggle('visible', hasAny);
}

function renderInfoPanel() {
  const isNarrow = window.innerWidth <= 560;
  const infoVisible = isNarrow ? appDiv.classList.contains('show-info-narrow') : showInfoPanel;
  if (!infoVisible) return;
  const t = I18N[lang];
  const info = snapshot.info;
  const ctx = snapshot.context;
  const nextKey = JSON.stringify([
    lang,
    ctx?.totalTokens || 0,
    ctx?.cacheReadTokens || 0,
    ctx?.outputTokens || 0,
    snapshot.tokensByStation || {},
    info?.sessionModels || [],
    info?.usedSkills || [],
    info?.usedMcp || [],
    info?.plugins?.length || 0,
    info?.hooks?.length || 0,
    (info?.mcpServers || []).map((m) => `${m.name}:${m.count || 0}:${m.active ? 1 : 0}`).join(','),
    (info?.subagents || []).map((s) => `${s.conversationId}:${s.callCount}:${s.active ? 1 : 0}:${s.currentAction}`).join(','),
  ]);
  if (nextKey === lastInfoKey) return;
  lastInfoKey = nextKey;

  infoCol.innerHTML = '';

  // Card 1: Models & Context
  const modelsCard = el('div', { class: 'info-card' });
  const mcTitle = el('div', { class: 'info-card-title' });
  mcTitle.append(
    el('span', {}, t.modelsTitle),
    el('span', {}, ctx && ctx.totalTokens > 0 ? `${Math.round((ctx.ratio || 0) * 100)}%` : '')
  );
  modelsCard.appendChild(mcTitle);

  const sModels = info?.sessionModels || [];
  if (sModels.length === 0) {
    modelsCard.appendChild(el('div', { class: 'info-empty' }, shortModel(snapshot.model)));
  } else {
    for (const m of sModels) {
      const row = el('div', { class: 'info-row' });
      const left = el('div', { class: 'info-row-main' });
      const tagClass =
        m.role === 'plan' ? 'is-plan' : m.role === 'exec' ? 'is-exec' : m.role === 'subagent' ? 'is-sub' : '';
      const tagText =
        m.role === 'plan' ? t.plan : m.role === 'exec' ? t.exec : m.role === 'subagent' ? 'sub' : 'mdl';
      left.append(
        el('span', { class: `info-tag ${tagClass}` }, tagText),
        el('span', { class: 'info-name', title: m.model }, shortModel(m.model))
      );
      const right = el(
        'span',
        { class: 'info-mono' },
        `${m.count}×${m.durationMs >= 100 ? ` · ${fmtDuration(m.durationMs)}` : ''}`
      );
      row.append(left, right);
      modelsCard.appendChild(row);
    }
  }

  if (ctx && ctx.totalTokens > 0) {
    const hitPct = Math.round((ctx.cacheHitRatio || 0) * 100);
    const cr = el('div', { class: 'info-row', style: 'margin-top:2px;padding-top:3px;border-top:1px solid var(--border-subtle)' });
    cr.append(
      el(
        'span',
        { class: 'info-mono' },
        `${t.input} ${fmtTokens(ctx.inputTokens)} · ${t.cacheHit} ${hitPct}%${ctx.cacheReadTokens > 0 ? ` (${fmtTokens(ctx.cacheReadTokens)})` : ''}`
      ),
      el('span', { class: 'info-mono' }, `${t.output} ${fmtTokens(ctx.outputTokens)}`)
    );
    modelsCard.appendChild(cr);
  }

  const tokEntries = Object.entries(snapshot.tokensByStation || {})
    .filter(([, v]) => (Number(v) || 0) > 0)
    .sort((a, b) => (Number(b[1]) || 0) - (Number(a[1]) || 0))
    .slice(0, 3);
  if (tokEntries.length > 0) {
    const tr = el('div', { class: 'info-row' });
    const wrap = el('div', { class: 'info-tags', style: 'flex-wrap:wrap' });
    for (const [stId, val] of tokEntries) {
      const def = STATION_MAP.get(stId as StationId);
      wrap.append(
        el(
          'span',
          { class: 'info-tag', style: def ? `color:${def.color}` : '' },
          `${def?.label[lang] || stId} +${fmtTokens(Number(val) || 0)}`
        )
      );
    }
    tr.append(wrap);
    modelsCard.appendChild(tr);
  }
  infoCol.appendChild(modelsCard);

  // Card 2: Used this session (Skills & MCP)
  const usedCard = el('div', { class: 'info-card' });
  const uTitle = el('div', { class: 'info-card-title' });
  const usedSkills = info?.usedSkills || [];
  const usedMcp = info?.usedMcp || [];
  uTitle.append(
    el('span', {}, t.sessionUsedTitle),
    el('span', {}, String(usedSkills.length + usedMcp.length))
  );
  usedCard.appendChild(uTitle);
  if (usedSkills.length === 0 && usedMcp.length === 0) {
    usedCard.appendChild(el('div', { class: 'info-empty' }, t.noneYet));
  } else {
    for (const s of usedSkills.slice(0, 5)) {
      const r = el('div', { class: 'info-row' });
      const l = el('div', { class: 'info-row-main' });
      l.append(el('span', { class: 'info-tag' }, 'skill'), el('span', { class: 'info-name' }, s.name));
      r.append(l, el('span', { class: 'info-mono' }, `${s.count}×`));
      usedCard.appendChild(r);
    }
    for (const m of usedMcp.slice(0, 5)) {
      const r = el('div', { class: 'info-row' });
      const l = el('div', { class: 'info-row-main' });
      l.append(el('span', { class: 'info-tag is-mcp' }, 'mcp'), el('span', { class: 'info-name', title: m.name }, m.name));
      r.append(l, el('span', { class: 'info-mono' }, `${m.count}×`));
      usedCard.appendChild(r);
    }
  }
  infoCol.appendChild(usedCard);

  // Card 3: Installed Plugins
  const plugins = info?.plugins || [];
  const pCard = el('div', { class: 'info-card' });
  const pTitle = el('div', { class: 'info-card-title' });
  pTitle.append(
    el('span', {}, t.pluginsTitle),
    el('span', {}, `${plugins.length}${info?.totalSkillsCount ? ` · ${info.totalSkillsCount} ${t.skillsWord}` : ''}`)
  );
  pCard.appendChild(pTitle);
  if (plugins.length === 0) {
    pCard.appendChild(el('div', { class: 'info-empty' }, t.noneYet));
  } else {
    for (const p of plugins) {
      const r = el('div', { class: 'info-row' });
      const l = el('div', { class: 'info-row-main' });
      l.append(el('span', { class: 'info-name', title: `${p.name}${p.version ? ' v' + p.version : ''}` }, p.name));
      const tags = el('div', { class: 'info-tags' });
      if (p.hasMcp) tags.append(el('span', { class: 'info-tag is-mcp' }, 'MCP'));
      if (p.hasHooks) tags.append(el('span', { class: 'info-tag is-hook' }, 'H'));
      if (p.skillsCount > 0) tags.append(el('span', { class: 'info-tag' }, `S${p.skillsCount}`));
      if (p.hasRules) tags.append(el('span', { class: 'info-tag' }, 'R'));
      if (p.isBuiltin) tags.append(el('span', { class: 'info-tag' }, t.builtin));
      r.append(l, tags);
      pCard.appendChild(r);
    }
  }
  infoCol.appendChild(pCard);

  // Card 4: Subagents (when any spawned this session)
  const subagents = info?.subagents || [];
  if (subagents.length > 0) {
    const sCard = el('div', { class: 'info-card' });
    const sTitle = el('div', { class: 'info-card-title' });
    const activeSubs = subagents.filter((s) => s.active).length;
    sTitle.append(
      el('span', {}, t.subagentsTitle),
      el('span', {}, activeSubs > 0 ? `${activeSubs} / ${subagents.length}` : String(subagents.length))
    );
    sCard.appendChild(sTitle);
    for (const s of subagents) {
      const r = el('div', { class: 'info-row' });
      const l = el('div', { class: 'info-row-main' });
      l.append(
        el('span', { class: `mcp-dot${s.active ? ' is-active' : ''}` }),
        el('span', { class: 'info-name', title: s.currentAction || s.name }, s.name),
        el('span', { class: 'subagent-meta' }, shortModel(s.model))
      );
      r.append(
        l,
        el('span', { class: 'info-mono' }, `${s.callCount}c${s.durationMs >= 100 ? ` · ${fmtDuration(s.durationMs)}` : ''}`)
      );
      sCard.appendChild(r);
    }
    infoCol.appendChild(sCard);
  }

  // Card 5: Hooks & MCP Servers (with live MCP activity dots)
  const hooks = info?.hooks || [];
  const mcpList = info?.mcpServers || [];
  const hmCard = el('div', { class: 'info-card' });
  const hmTitle = el('div', { class: 'info-card-title' });
  hmTitle.append(el('span', {}, t.hooksMcpTitle), el('span', {}, `${hooks.length + mcpList.length}`));
  hmCard.appendChild(hmTitle);
  if (hooks.length === 0 && mcpList.length === 0) {
    hmCard.appendChild(el('div', { class: 'info-empty' }, t.noneYet));
  } else {
    for (const h of hooks) {
      const r = el('div', { class: 'info-row' });
      const l = el('div', { class: 'info-row-main' });
      l.append(el('span', { class: 'info-tag is-hook' }, 'hook'), el('span', { class: 'info-name', title: h.events.join(', ') }, h.name));
      r.append(l, el('span', { class: 'info-mono' }, `${h.events.length} ev`));
      hmCard.appendChild(r);
    }
    for (const m of mcpList) {
      const r = el('div', { class: 'info-row' });
      const l = el('div', { class: 'info-row-main' });
      l.append(
        el('span', { class: `mcp-dot${m.active ? ' is-active' : ''}` }),
        el('span', { class: 'info-tag is-mcp' }, 'mcp'),
        el('span', { class: 'info-name', title: m.plugin }, m.name)
      );
      r.append(l, el('span', { class: 'info-mono' }, m.count ? `${m.count}×` : ''));
      hmCard.appendChild(r);
    }
  }
  infoCol.appendChild(hmCard);
}

function applyLangText() {
  infoBtn.textContent = I18N[lang].infoBtn;
  langBtn.textContent = lang.toUpperCase();
  clearBtn.textContent = I18N[lang].clear;
  copySummaryBtn.textContent = I18N[lang].copySummary;
  copySummaryBtn.title = I18N[lang].copySummaryTitle;
  copySummaryBtn.setAttribute('aria-label', I18N[lang].copySummaryTitle);
  feedTitle.textContent = I18N[lang].recent;
  planTag.textContent = I18N[lang].plan;
  execTag.textContent = I18N[lang].exec;
  rmLabel.textContent = I18N[lang].reducedMotion;
  tbLabel.textContent = I18N[lang].showTimeBar;
  tdLabel.textContent = I18N[lang].showTokenDeltas;
  coLabel.textContent = I18N[lang].showCmdOut;
  skinLabel.textContent = I18N[lang].skinLabel;
  ctxScaleLabel.textContent = I18N[lang].ctxScaleLabel;
  bgLabel.textContent = I18N[lang].transparentLabel;
  ctxScaleSelect.options[0].textContent = I18N[lang].ctxFull;
  ctxScaleSelect.options[1].textContent = I18N[lang].ctxCompact;
  sendDiagBtn.textContent = I18N[lang].sendDiag;
  legendBtn.title = I18N[lang].legendTitle;
  legendBtn.setAttribute('aria-label', I18N[lang].legendTitle);
  if (legendPopover.classList.contains('open')) renderLegend();
  feedSearchInput.placeholder = I18N[lang].feedSearchPlaceholder;
  feedSearchInput.setAttribute('aria-label', I18N[lang].feedSearchPlaceholder);
  for (const ng of nodeGroups.values()) {
    ng.label.textContent = ng.def.label[lang];
  }
  sessionsKey = '';
  lastInfoKey = '';
  updateSessionsDropdown();
  renderStaticMap();
  renderTimeBar();
  renderAnomalies();
  renderFeed();
  renderStats();
  renderInfoPanel();
}

function formatSessionLabel(s: SessionMeta): string {
  const time = fmtClock(s.lastTs);
  if (s.isSubagent) {
    const model = s.model && s.model !== 'model' ? shortModel(s.model) : '';
    const parts = [I18N[lang].subagent];
    if (model) parts.push(model);
    if (time) parts.push(time);
    return `${parts.join(' · ')} (${s.eventCount})`;
  }
  const ws = s.workspace ? ` · ${s.workspace}` : '';
  const timePart = time ? ` · ${time}` : '';
  return `${I18N[lang].chat}${ws}${timePart} (${s.eventCount})`;
}

function updateSessionsDropdown() {
  const nextKey = `${lang}|${selectedSessionId}|${snapshot.sessions
    .map((s) => `${s.conversationId}:${s.eventCount}:${s.isSubagent ? 1 : 0}:${s.workspace || ''}:${s.model || ''}`)
    .join(',')}`;
  if (nextKey === sessionsKey) return;
  sessionsKey = nextKey;

  sessionSelect.innerHTML = '';
  sessionSelect.appendChild(el('option', { value: 'all' }, I18N[lang].allLive));
  for (const s of snapshot.sessions) {
    sessionSelect.appendChild(el('option', { value: s.conversationId }, formatSessionLabel(s)));
  }
  sessionSelect.value =
    selectedSessionId === 'all' ||
    snapshot.sessions.some((s) => s.conversationId === selectedSessionId)
      ? selectedSessionId
      : 'all';
}

function pickLane(station: StationId, direction: string, startAt: number): number {
  let concurrent = 0;
  for (const p of pulses) {
    if (
      p.station === station &&
      p.direction === direction &&
      Math.abs(p.startedAt - startAt) < 320
    ) {
      concurrent++;
    }
  }
  if (concurrent === 0) return 0;
  const step = Math.ceil(concurrent / 2);
  return concurrent % 2 === 1 ? step : -step;
}

function schedulePulse(item: FeedItem, baseAt: number) {
  if (item.hookEvent === 'Stop' && !item.isSubagent) {
    answerWaveStart = baseAt;
  }

  if (item.station === 'model') {
    pulses.push({
      station: 'model',
      fromStation: 'model',
      isSubagent: false,
      direction: 'ring',
      startedAt: baseAt,
      durationMs: 650,
      error: item.error,
      touched: false,
      calloutText: '',
      lane: 0,
    });
    return;
  }

  const key = item.toolCallId || '';
  const calloutText = formatCallout(item);
  const isSub = Boolean(item.isSubagent) && item.station !== 'agents';
  const fromStation: StationId = isSub ? 'agents' : 'model';

  if (item.phase === 'start' || item.phase === 'instant') {
    pulses.push({
      station: item.station,
      fromStation,
      isSubagent: isSub,
      direction: 'out',
      startedAt: baseAt,
      durationMs: PULSE_DURATION_MS,
      error: item.error,
      touched: false,
      calloutText,
      lane: pickLane(item.station, 'out', baseAt),
    });
    if (key) outStartByCall.set(key, baseAt);
    outStartByStation.set(item.station, baseAt);
    return;
  }

  const prevOut = (key && outStartByCall.get(key)) || outStartByStation.get(item.station);
  const startAt = prevOut !== undefined ? Math.max(baseAt, prevOut + RETURN_DELAY_MS) : baseAt;
  pulses.push({
    station: item.station,
    fromStation,
    isSubagent: isSub,
    direction: 'in',
    startedAt: startAt,
    durationMs: PULSE_DURATION_MS,
    error: item.error,
    touched: false,
    calloutText,
    lane: pickLane(item.station, 'in', startAt),
  });
  if (key) outStartByCall.delete(key);
}

function scheduleBatch(newItems: FeedItem[]) {
  if (newItems.length === 0) return;
  const now = performance.now();
  let offset = 0;
  for (const item of newItems) {
    const startAt = now + Math.min(offset, MAX_BACKLOG_MS);
    schedulePulse(item, startAt);
    offset += item.phase !== 'end' ? STAGGER_MS : 35;
  }
  if (pulses.length > 80) pulses = pulses.slice(-80);
}

function ingestSnapshot(next: Snapshot, animateNew = true) {
  if (!next || typeof next !== 'object') return;
  if (next.now) serverClockOffset = next.now - Date.now();
  if (next.unchanged) return;
  snapshot = next;

  // Hydrate persisted preferences once on first server snapshot
  if (!prefsHydrated && next.prefs) {
    prefsHydrated = true;
    const p = next.prefs;
    lang = p.lang === 'ru' ? 'ru' : 'en';
    zoomIdx = Math.min(ZOOM_LEVELS.length - 1, Math.max(0, p.zoomIdx ?? 2));
    reducedMotion = Boolean(p.reducedMotion);
    showTimeBar = p.showTimeBar !== false;
    showTokenDeltas = p.showTokenDeltas !== false;
    showInfoPanel = p.showInfoPanel !== false;
    showCommandOutput = p.showCommandOutput !== false;
    contextMode = p.contextMode === 'compact' ? 'compact' : 'full';
    skin = p.skin || 'default';
    transparentBg = Boolean(p.transparentBg);

    rmCheck.checked = reducedMotion;
    tbCheck.checked = showTimeBar;
    tdCheck.checked = showTokenDeltas;
    coCheck.checked = showCommandOutput;
    bgCheck.checked = transparentBg;
    skinSelect.value = skin;
    ctxScaleSelect.value = contextMode;
    appDiv.classList.toggle('hide-info', !showInfoPanel);
    infoBtn.classList.toggle('active', showInfoPanel);
    applyAppearance();
    applyZoom();
    applyLangText();
  }

  const feed = Array.isArray(next.feed) ? next.feed : [];
  const rows = Array.isArray(next.rows) ? next.rows : [];
  if (!initializedFeed) {
    let maxSeq = Number(next.latestSeq) || 0;
    for (const item of feed) {
      if ((item.seq || 0) > maxSeq) maxSeq = item.seq;
    }
    for (const r of rows) {
      if (r.kind === 'switch') seenSwitchIds.add(r.id);
    }
    lastSeenSeq = maxSeq;
    initializedFeed = true;
  } else if (animateNew) {
    if ((next.latestSeq || 0) < lastSeenSeq) {
      lastSeenSeq = 0;
      pulses = [];
      outStartByCall.clear();
      outStartByStation.clear();
      seenSwitchIds.clear();
    }
    const newItems: FeedItem[] = [];
    let maxSeq = lastSeenSeq;
    for (const item of feed) {
      const seq = Number(item.seq) || 0;
      if (seq > lastSeenSeq) {
        newItems.push(item);
        if (seq > maxSeq) maxSeq = seq;
      }
    }
    lastSeenSeq = maxSeq;
    scheduleBatch(newItems);

    // Subtle hub switch ring when Orchestrator switches model
    for (const r of rows) {
      if (r.kind === 'switch' && !seenSwitchIds.has(r.id)) {
        seenSwitchIds.add(r.id);
        pulses.push({
          station: 'model',
          fromStation: 'model',
          isSubagent: false,
          direction: 'switch',
          startedAt: performance.now(),
          durationMs: 780,
          error: false,
          touched: true,
          calloutText: '',
          lane: 0,
          colorOverride: PLAN_COLOR,
        });
      }
    }
  }

  updateSessionsDropdown();
  renderStaticMap();
  renderRouteGeometry();
  renderStats();
  renderFeed();
  if (
    (next.active && next.active.length > 0) ||
    next.modelActive ||
    (next.activeSubagents || 0) > 0 ||
    pulses.length > 0 ||
    answerWaveStart > 0
  ) {
    lastActivityPerf = performance.now();
  }
  ensureAnimating();
}

function renderStaticMap() {
  const counts = snapshot.counts || emptyCounts();
  const errors = snapshot.errors || emptyCounts();
  const turnErrs = snapshot.turnErrors || {};
  const tokMap = snapshot.tokensByStation || {};
  const activeArr = snapshot.active || [];
  const nextStaticKey = JSON.stringify([
    lang,
    showTokenDeltas,
    snapshot.model,
    snapshot.totalEvents,
    snapshot.context?.totalTokens || 0,
    snapshot.context?.limitTokens || 0,
    snapshot.orchestrator?.activeRole || '',
    snapshot.orchestrator?.planner.active || false,
    snapshot.orchestrator?.executor.active || false,
    activeArr.map((a) => a.station).join(','),
    counts,
    turnErrs,
    showTokenDeltas ? tokMap : null,
    (snapshot.info?.mcpServers || []).map((m) => `${m.name}:${m.count || 0}:${m.active ? 1 : 0}`).join(','),
  ]);
  if (nextStaticKey === lastStaticKey) return;
  lastStaticKey = nextStaticKey;
  const activeByStation = new Map<StationId, number>();
  for (const a of activeArr) {
    activeByStation.set(a.station, (activeByStation.get(a.station) || 0) + 1);
  }

  let maxCount = 1;
  for (const st of OUTER_STATIONS) {
    const c = counts[st.id] || 0;
    if (c > maxCount) maxCount = c;
  }

  for (const st of OUTER_STATIONS) {
    const c = counts[st.id] || 0;
    const err = errors[st.id] || 0;
    const tErr = Number(turnErrs[st.id]) || 0;
    const conc = activeByStation.get(st.id) || 0;
    const tok = Number(tokMap[st.id]) || 0;
    const spoke = spokeEls.get(st.id)!;
    const ng = nodeGroups.get(st.id)!;

    const wear = c > 0 ? Math.min(1, Math.log1p(c) / Math.log1p(Math.max(4, maxCount))) : 0;
    spoke.setAttribute('stroke', c > 0 ? st.color : 'var(--border)');
    spoke.setAttribute('stroke-width', (1.1 + wear * 3.1).toFixed(2));
    spoke.setAttribute('opacity', (0.28 + wear * 0.56).toFixed(2));

    ng.icon.setAttribute('stroke', err > 0 && c === err ? 'var(--err)' : st.color);
    ng.icon.setAttribute('opacity', c > 0 || conc > 0 ? '0.95' : '0.48');
    ng.label.setAttribute('fill', c > 0 ? 'var(--fg)' : 'var(--fg-muted)');

    if (c > 0) {
      ng.count.textContent =
        showTokenDeltas && tok > 0 ? `${c} · +${fmtTokens(tok)}` : String(c);
    } else {
      ng.count.textContent = '';
    }
    ng.count.setAttribute('fill', 'var(--fg-subtle)');

    if (tErr > 0) {
      ng.errBadge.setAttribute('display', 'inline');
      ng.errBadgeText.textContent = tErr > 9 ? '9+' : String(tErr);
    } else {
      ng.errBadge.setAttribute('display', 'none');
    }

    if (conc > 1) {
      ng.concBadge.setAttribute('display', 'inline');
      ng.concBadgeText.textContent = `×${conc}`;
    } else {
      ng.concBadge.setAttribute('display', 'none');
    }
  }

  // Update 4 tiny MCP indicator dots around Network station
  const mcpList = (snapshot.info?.mcpServers || []).filter((m) => m.active || (m.count || 0) > 0);
  for (let i = 0; i < mcpNodeDots.length; i++) {
    const m = mcpList[i];
    if (m) {
      mcpNodeDots[i].setAttribute('opacity', m.active ? '1' : '0.6');
      mcpNodeDots[i].setAttribute('fill', m.active ? '#10b981' : '#38bdf8');
    } else {
      mcpNodeDots[i].setAttribute('opacity', '0');
    }
  }

  // Center hub & context ring
  const orch = snapshot.orchestrator && snapshot.orchestrator.enabled ? snapshot.orchestrator : null;
  let ctxSummary = '';
  if (snapshot.context && snapshot.context.limitTokens > 0) {
    const ratio = Math.min(1, Math.max(0, snapshot.context.ratio || 0));
    ctxArc.setAttribute('stroke-dashoffset', (CTX_C * (1 - ratio)).toFixed(2));
    const pct = Math.round(ratio * 100);
    const color =
      ratio >= 0.9 ? 'var(--err)' : ratio >= 0.7 ? 'var(--warn)' : 'var(--accent)';
    ctxArc.setAttribute('stroke', color);
    ctxSummary = `${fmtTokens(snapshot.context.totalTokens)} · ${pct}%`;
  } else {
    ctxArc.setAttribute('stroke-dashoffset', CTX_C.toFixed(2));
  }

  if (orch) {
    singleHubGroup.setAttribute('display', 'none');
    dualHubGroup.setAttribute('display', 'inline');
    planModelText.textContent = shortModel(orch.planner.model);
    execModelText.textContent = shortModel(orch.executor.model);
    dualCtxText.textContent = ctxSummary;
    const isPlan = orch.activeRole === 'plan';
    const isExec = orch.activeRole === 'exec';
    planGroup.setAttribute('opacity', isPlan ? '1' : isExec ? '0.45' : '0.78');
    execGroup.setAttribute('opacity', isExec ? '1' : isPlan ? '0.45' : '0.78');
    planDot.setAttribute('r', isPlan && orch.planner.active ? '3.4' : '2.6');
    execDot.setAttribute('r', isExec && orch.executor.active ? '3.4' : '2.6');
    const roleColor = isPlan ? PLAN_COLOR : isExec ? EXEC_COLOR : 'var(--border)';
    hubCircle.setAttribute('stroke', isPlan || isExec ? roleColor : 'var(--border)');
    hubBreathRing.setAttribute('stroke', isPlan ? PLAN_COLOR : EXEC_COLOR);
  } else {
    dualHubGroup.setAttribute('display', 'none');
    singleHubGroup.setAttribute('display', 'inline');
    hubCircle.setAttribute('stroke', 'var(--border)');
    hubBreathRing.setAttribute('stroke', '#38bdf8');
    hubModelText.textContent = shortModel(snapshot.model);
    const mc = counts.model || 0;
    hubCountText.textContent = mc > 0 ? `${mc}×` : '';
    hubCtxText.textContent = ctxSummary;
  }
}

function renderRouteGeometry() {
  const route = Array.isArray(snapshot.route) ? snapshot.route : [];
  const nextKey = route.map((l) => `${l.from}>${l.to}:${l.ts}:${l.error ? 1 : 0}`).join('|');
  if (nextKey === lastRouteKey) return;
  lastRouteKey = nextKey;

  layerRoute.innerHTML = '';
  cachedRouteEls = [];
  for (let i = 0; i < route.length; i++) {
    const leg = route[i];
    const p1 = stationPos(leg.from);
    const p2 = stationPos(leg.to);
    const isNewest = i === route.length - 1;
    const mx = (p1.x + p2.x) * 0.5 * 0.8 + CX * 0.2;
    const my = (p1.y + p2.y) * 0.5 * 0.8 + CY * 0.2;
    const d = `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    const pathEl = svgEl('path', {
      d,
      fill: 'none',
      stroke: leg.error ? 'var(--err)' : 'var(--accent)',
      'stroke-width': isNewest ? 1.6 : 1.0,
      'stroke-linecap': 'round',
      'stroke-dasharray': isNewest ? 'none' : '3 3',
      opacity: 0,
    });
    layerRoute.appendChild(pathEl);
    cachedRouteEls.push({ path: pathEl, leg, isNewest });
  }
}

function renderStats() {
  const t = I18N[lang];
  const active = snapshot.active || [];
  const activeOldestId = active.length > 0 ? active[0].id : '';
  const totalErrs = Object.values(snapshot.errors || {}).reduce((a, b) => a + (b || 0), 0);
  const nextStatsKey = `${lang}|${active.length}|${activeOldestId}|${snapshot.modelActive ? 1 : 0}|${snapshot.orchestrator?.activeRole || ''}|${snapshot.model}|${snapshot.latestSeq || 0}|${Math.round((snapshot.totalDurationMs || 0) / 200)}|${totalErrs}|${snapshot.context?.totalTokens || 0}|${snapshot.context?.limitTokens || 0}`;
  if (nextStatsKey === lastStatsKey) {
    renderTimeBar();
    renderAnomalies();
    renderInfoPanel();
    if (hoveredHub) renderHubTooltip();
    return;
  }
  lastStatsKey = nextStatsKey;
  statsLeft.innerHTML = '';
  liveOldestEl = null;

  if (active.length > 0) {
    let oldest = active[0];
    for (const c of active) {
      if (c.startedAt < oldest.startedAt) oldest = c;
    }
    const wallNow = Date.now() + serverClockOffset;
    const elapsed = Math.max(0, wallNow - oldest.startedAt);
    const verb = oldest.verb && oldest.verb !== oldest.target ? `${oldest.verb} ` : '';
    const liveSpan = el(
      'span',
      { class: 'live-timer', style: 'margin-left:0' },
      `● ${verb}${oldest.target} · ${fmtDuration(elapsed)}`
    );
    liveOldestEl = liveSpan;
    statsLeft.append(liveSpan);
  } else if (snapshot.modelActive) {
    const orch = snapshot.orchestrator && snapshot.orchestrator.enabled ? snapshot.orchestrator : null;
    if (orch && orch.activeRole === 'plan') {
      statsLeft.append(
        el(
          'span',
          { style: `color:${PLAN_COLOR};font-weight:500` },
          `● ${t.planning} (${shortModel(orch.planner.model)})…`
        )
      );
    } else if (orch && orch.activeRole === 'exec') {
      statsLeft.append(
        el(
          'span',
          { style: `color:${EXEC_COLOR};font-weight:500` },
          `● ${t.executing} (${shortModel(orch.executor.model)})…`
        )
      );
    } else {
      statsLeft.append(
        el(
          'span',
          { style: 'color:var(--accent);font-weight:500' },
          `● ${t.thinking} (${shortModel(snapshot.model)})…`
        )
      );
    }
  } else {
    const callRows = (snapshot.rows || []).filter((r) => r.kind === 'call');
    const callCount = callRows.length;
    const totalMs = Number(snapshot.totalDurationMs) || 0;
    const totalErrs = Object.values(snapshot.errors || {}).reduce((a, b) => a + (b || 0), 0);
    if (callCount === 0 && totalMs === 0) {
      statsLeft.textContent = t.idle;
    } else {
      statsLeft.append(
        el('strong', {}, String(callCount)),
        document.createTextNode(` ${t.calls}`)
      );
      if (totalMs >= 100) {
        statsLeft.append(document.createTextNode(` · ${fmtDuration(totalMs)}`));
      }
      if (totalErrs > 0) {
        statsLeft.append(
          document.createTextNode(' · '),
          el('span', { style: 'color:var(--err);font-weight:500' }, `${totalErrs} ${t.errShort}`)
        );
      }
    }
  }

  if (snapshot.context && snapshot.context.totalTokens > 0) {
    const hitPct = Math.round((snapshot.context.cacheHitRatio || 0) * 100);
    statsRight.textContent = `${fmtTokens(snapshot.context.totalTokens)}/${fmtTokens(snapshot.context.limitTokens)}${
      hitPct > 0 ? ` · ${t.cacheHit} ${hitPct}%` : ''
    }`;
  } else {
    statsRight.textContent = '';
  }

  renderTimeBar();
  renderAnomalies();
  renderInfoPanel();
  if (hoveredHub) renderHubTooltip();
}

function renderCallRowElement(row: LogicalCallRow, now: number, isChild = false, foldCount = 0, groupId = ''): HTMLElement {
  const def = STATION_MAP.get(row.station) || STATION_DEFS[0];
  const isRunning = row.status === 'running';
  const isErr = row.error;
  const hasLongErr = isErr && Boolean(row.errorText);
  const hasOutput = showCommandOutput && Boolean(row.outputPreview);
  const canToggle = foldCount > 1 || hasLongErr || hasOutput;
  const toggleKey = foldCount > 1 ? groupId : row.id;
  const isExpanded = canToggle && expandedIds.has(toggleKey);

  const classes = ['feed-row'];
  if (isErr) classes.push('is-error');
  if (isRunning) classes.push('is-running');
  if (isChild) classes.push('is-child');
  if (canToggle) classes.push('is-clickable');

  const rowEl = el('div', { class: classes.join(' ') });
  if (canToggle) {
    rowEl.addEventListener('click', () => {
      if (expandedIds.has(toggleKey)) expandedIds.delete(toggleKey);
      else expandedIds.add(toggleKey);
      renderFeed();
    });
  }

  const iconWrap = el('span', { class: 'feed-icon' });
  if (isRunning) {
    iconWrap.appendChild(el('span', { class: 'feed-run-dot', style: `background:${def.color}` }));
  } else {
    iconWrap.appendChild(createMiniIcon(row.station, isErr ? 'var(--err)' : def.color));
  }

  const stLabel = el('span', { class: 'feed-station' }, def.label[lang]);
  const labelName = row.target || def.label[lang];
  const verbPrefix = row.verb && row.verb !== labelName && !isErr ? `${row.verb} ` : '';
  const target = el('span', { class: 'feed-target', title: `${verbPrefix}${labelName}` });
  if (canToggle) {
    target.appendChild(el('span', { class: 'feed-chevron' }, isExpanded ? '▾' : '▸'));
  }
  const subPrefix = row.isSubagent ? `↳ ${row.subagentName ? row.subagentName + ' · ' : ''}` : '';
  target.appendChild(
    document.createTextNode(`${isErr ? '✕ ' : subPrefix}${verbPrefix}${labelName}`)
  );
  if (row.openUri && foldCount <= 1) {
    const openBtn = el('button', { type: 'button', class: 'open-file-btn', title: 'Open in editor' }, '↗');
    openBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      void app
        .request(
          {
            method: 'com.google.antigravity/toggle-aux-pane',
            params: { tabType: 'fileView', uri: row.openUri },
          },
          z.object({ isError: z.boolean().optional() }).passthrough()
        )
        .catch(() => {
          // ignore on surfaces without aux pane
        });
    });
    target.appendChild(openBtn);
  }
  if (foldCount > 1) {
    target.appendChild(el('span', { class: 'feed-fold-badge' }, `+${foldCount - 1}`));
  }

  const dur = el('span', { class: 'feed-dur' });
  if (typeof row.exitCode === 'number') {
    dur.title = `exit ${row.exitCode}`;
  }
  if (isRunning) {
    const liveDur = el('span', {}, fmtDuration(Math.max(0, now - row.startedAt)));
    dur.appendChild(liveDur);
    runningDurEls.set(row.id, { el: liveDur, startedAt: row.startedAt });
  } else {
    const errLabel =
      isErr && typeof row.exitCode === 'number' && row.exitCode !== 0
        ? `exit ${row.exitCode}`
        : 'ERR';
    dur.appendChild(document.createTextNode(isErr ? errLabel : fmtDuration(row.durationMs)));
  }
  if (showTokenDeltas && row.deltaTokens && row.deltaTokens > 0) {
    const prefix = row.deltaShared ? '~+' : '+';
    dur.appendChild(el('span', { class: 'feed-delta' }, `${prefix}${fmtTokens(row.deltaTokens)}`));
  }

  const age = el('span', { class: 'feed-time' }, isRunning ? '' : fmtAge(row.ts, now, lang));
  if (!isRunning) age.dataset.ts = String(row.ts);
  rowEl.append(iconWrap, stLabel, target, dur, age);

function makeCopyButton(text: string): HTMLButtonElement {
  const btn = el(
    'button',
    { type: 'button', class: 'copy-btn', title: I18N[lang].copy, 'aria-label': I18N[lang].copy },
    '📋'
  ) as HTMLButtonElement;
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const markDone = () => {
      btn.textContent = '✓';
      window.setTimeout(() => {
        btn.textContent = '📋';
      }, 1200);
    };
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(markDone).catch(() => fallbackCopy(text, markDone));
    } else {
      fallbackCopy(text, markDone);
    }
  });
  return btn;
}

function fallbackCopy(text: string, onDone: () => void) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    onDone();
  } catch {
    // ignore
  }
}

  if (hasLongErr && row.errorText) {
    const errDiv = el(
      'div',
      { class: `feed-err-msg${isExpanded ? ' is-expanded' : ''}`, title: row.errorText },
      row.errorText
    );
    if (isExpanded) errDiv.appendChild(makeCopyButton(row.errorText));
    rowEl.append(errDiv);
  } else if (isErr && hasOutput && row.outputPreview && !isExpanded) {
    const lastLine = row.outputPreview.split('\n').pop() || row.outputPreview;
    rowEl.append(el('div', { class: 'feed-err-msg', title: lastLine }, lastLine));
  }
  if (hasOutput && row.outputPreview && isExpanded && foldCount <= 1) {
    const outDiv = el('div', { class: 'feed-output' }, row.outputPreview);
    outDiv.appendChild(makeCopyButton(row.outputPreview));
    rowEl.append(outDiv);
  }
  return rowEl;
}

function renderFeed() {
  const allRows = Array.isArray(snapshot.rows) ? snapshot.rows : [];
  const totalErrors = Object.values(snapshot.errors || {}).reduce((a, b) => a + (b || 0), 0);
  const outputCount = allRows.reduce(
    (n, r) => n + (r.kind === 'call' && r.outputPreview ? 1 : 0),
    0
  );
  const nextFeedKey = `${lang}|${snapshot.latestSeq || 0}|${allRows.length}|${outputCount}|${totalErrors}|${filterStation}|${filterErrorsOnly ? 1 : 0}|${feedSearchQuery}|${showTokenDeltas ? 1 : 0}|${showCommandOutput ? 1 : 0}|${canUpdateModelContext ? 1 : 0}|${(snapshot.active || []).map((a) => a.id).join(',')}|${Array.from(expandedIds).sort().join(',')}`;
  if (nextFeedKey === lastFeedKey) {
    if (hoveredStation) renderTooltip(hoveredStation);
    return;
  }
  lastFeedKey = nextFeedKey;

  const now = Date.now() + serverClockOffset;
  runningDurEls.clear();

  if (totalErrors > 0) {
    errorFilterPill.style.display = 'inline-flex';
    errorFilterPill.textContent = `⚠ ${totalErrors}`;
    errorFilterPill.classList.toggle('active', filterErrorsOnly);
    errorFilterPill.title = I18N[lang].errorsOnly;
  } else {
    filterErrorsOnly = false;
    errorFilterPill.style.display = 'none';
  }

  if (filterStation) {
    const fDef = STATION_MAP.get(filterStation);
    stationFilterPill.style.display = 'inline-flex';
    stationFilterPill.textContent = `${fDef?.label[lang] || filterStation} ×`;
  } else {
    stationFilterPill.style.display = 'none';
  }

  const hasDiag =
    totalErrors > 0 || Boolean(snapshot.anomalies?.errorStreak || snapshot.anomalies?.loop);
  sendDiagBtn.style.display = canUpdateModelContext && hasDiag ? 'inline-flex' : 'none';

  const runningRows: LogicalCallRow[] = [];
  const historyRows: LogicalRow[] = [];

  for (const r of allRows) {
    if (filterStation && r.kind === 'call' && r.station !== filterStation) continue;
    if (filterStation && r.kind !== 'call') continue;
    if (filterErrorsOnly && !(r.kind === 'call' && r.error) && !(r.kind === 'turn' && !r.ok)) continue;
    if (feedSearchQuery) {
      let matched = false;
      if (r.kind === 'call') {
        const hay = `${r.target} ${r.station} ${r.verb || ''} ${r.errorText || ''} ${r.outputPreview || ''} ${r.subagentName || ''}`.toLowerCase();
        matched = hay.includes(feedSearchQuery);
      } else if (r.kind === 'switch') {
        matched = `${r.fromModel} ${r.toModel}`.toLowerCase().includes(feedSearchQuery);
      } else {
        matched = 'turn'.includes(feedSearchQuery);
      }
      if (!matched) continue;
    }
    if (r.kind === 'call' && r.status === 'running') {
      runningRows.push(r);
    } else {
      historyRows.push(r);
    }
  }

  // Newest first for history; running always pinned at top
  historyRows.reverse();
  const visibleCount = runningRows.length + historyRows.length;
  feedCount.textContent = String(visibleCount);
  feedList.innerHTML = '';

  if (visibleCount === 0) {
    feedList.appendChild(el('div', { class: 'feed-empty' }, filterErrorsOnly ? I18N[lang].noErrors : I18N[lang].empty));
    return;
  }

  // 1. Pinned running rows
  for (const rr of runningRows) {
    feedList.appendChild(renderCallRowElement(rr, now));
  }

  // 2. Fold consecutive non-error completed calls on the same station
  let i = 0;
  while (i < historyRows.length) {
    const r = historyRows[i];
    if (r.kind === 'switch') {
      const sw = el('div', { class: 'feed-row is-switch' });
      sw.append(
        document.createTextNode(`◆ ${shortModel(r.fromModel)} → ${shortModel(r.toModel)}`),
        el('span', { class: 'feed-time', style: 'margin-left:auto' }, fmtAge(r.ts, now, lang))
      );
      feedList.appendChild(sw);
      i++;
      continue;
    }
    if (r.kind === 'turn') {
      const tr = el('div', { class: `feed-row is-turn${r.ok ? '' : ' is-error'}` });
      const label = r.ok ? `✓ ${I18N[lang].turnDone}` : `✕ ${I18N[lang].turnStopped}`;
      tr.append(
        el('span', {}, `${label}${r.durationMs ? ` · ${fmtDuration(r.durationMs)}` : ''}`),
        el('span', { class: 'feed-time' }, fmtAge(r.ts, now, lang))
      );
      feedList.appendChild(tr);
      i++;
      continue;
    }

    // Group consecutive completed non-error calls on the same station
    if (!r.error) {
      const group: LogicalCallRow[] = [r];
      let j = i + 1;
      while (j < historyRows.length) {
        const next = historyRows[j];
        if (next.kind === 'call' && !next.error && next.station === r.station) {
          group.push(next);
          j++;
        } else {
          break;
        }
      }
      if (group.length > 1) {
        const groupId = `grp-${group[group.length - 1].id}`;
        const sumDur = group.reduce((s, c) => s + (c.durationMs || 0), 0);
        const sumTok = group.reduce((s, c) => s + (c.deltaTokens || 0), 0);
        const synthetic: LogicalCallRow = {
          ...group[0],
          durationMs: sumDur > 0 ? sumDur : group[0].durationMs,
          deltaTokens: sumTok > 0 ? sumTok : null,
          deltaShared: group.some((c) => c.deltaShared),
        };
        feedList.appendChild(renderCallRowElement(synthetic, now, false, group.length, groupId));
        if (expandedIds.has(groupId)) {
          for (const child of group) {
            feedList.appendChild(renderCallRowElement(child, now, true));
          }
        }
        i = j;
        continue;
      }
    }

    feedList.appendChild(renderCallRowElement(r, now));
    i++;
  }

  if (hoveredStation) renderTooltip(hoveredStation);
}

function ensureAnimating() {
  if (rafId === null) {
    rafId = requestAnimationFrame(tick);
  }
}

// ---------- On-demand 60fps animation loop (sleeps completely when idle) ----------
function tick() {
  rafId = null;
  const perfNow = performance.now();
  const wallNow = Date.now() + serverClockOffset;
  let keepRunning = false;

  // 1. Pooled pulses with parallel side-by-side lane offsets
  const kept: Pulse[] = [];
  let poolIdx = 0;

  for (let i = 0; i < pulses.length; i++) {
    const p = pulses[i];
    if (perfNow < p.startedAt) {
      kept.push(p);
      keepRunning = true;
      continue;
    }
    const t = (perfNow - p.startedAt) / p.durationMs;
    if (t >= 1) {
      if (p.direction === 'in') {
        stationLastTouch.set('model', { ts: perfNow, error: p.error });
        keepRunning = true;
      }
      continue;
    }
    kept.push(p);
    keepRunning = true;

    if (p.calloutText && p.direction === 'out' && t >= 0.04) {
      showCallout(p.station, p.calloutText, p.error, perfNow);
      p.calloutText = '';
    }
    if (!p.touched && p.direction === 'out' && t >= 0.85) {
      p.touched = true;
      stationLastTouch.set(p.station, { ts: perfNow, error: p.error });
    } else if (!p.touched && p.direction === 'in' && t <= 0.15) {
      p.touched = true;
      stationLastTouch.set(p.station, { ts: perfNow, error: p.error });
      if (p.calloutText) {
        showCallout(p.station, p.calloutText, p.error, perfNow);
        p.calloutText = '';
      }
    } else if (!p.touched && p.direction === 'ring') {
      p.touched = true;
      stationLastTouch.set('model', { ts: perfNow, error: p.error });
    }

    const ease = 1 - Math.pow(1 - t, 3);
    const def = STATION_MAP.get(p.station);
    const color = p.error ? '#ef4444' : p.colorOverride || def?.color || '#38bdf8';

    if (reducedMotion || p.direction === 'ring' || p.direction === 'switch') {
      if (p.direction === 'ring' || p.direction === 'switch') {
        const r = HUB_R + 2 + ease * (p.direction === 'switch' ? 24 : 18);
        hubPulseRing.setAttribute('r', r.toFixed(1));
        hubPulseRing.setAttribute('stroke', color);
        hubPulseRing.setAttribute('opacity', ((1 - t) * 0.72).toFixed(2));
        hubPulseVisible = true;
      }
      continue;
    }

    if (poolIdx >= PULSE_POOL_SIZE) continue;
    const slot = pulsePool[poolIdx++];
    const origin = p.fromStation === 'agents' ? stationPos('agents') : { x: CX, y: CY };
    const pos = stationPos(p.station);
    const dx = pos.x - origin.x;
    const dy = pos.y - origin.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * (p.lane * 4.5);
    const ny = (dx / len) * (p.lane * 4.5);

    const u = p.direction === 'out' ? ease : 1 - ease;
    const x = origin.x + dx * u + nx;
    const y = origin.y + dy * u + ny;
    const tailLen = 0.18;
    const tailU = p.direction === 'out' ? Math.max(0, u - tailLen) : Math.min(1, u + tailLen);
    const tx = origin.x + dx * tailU + nx;
    const ty = origin.y + dy * tailU + ny;
    const opacity = (t < 0.78 ? 1 : Math.max(0, (1 - t) / 0.22)) * (p.isSubagent ? 0.85 : 1);

    if (!slot.visible) {
      slot.group.setAttribute('display', 'inline');
      slot.visible = true;
    }
    slot.tail.setAttribute('x1', tx.toFixed(1));
    slot.tail.setAttribute('y1', ty.toFixed(1));
    slot.tail.setAttribute('x2', x.toFixed(1));
    slot.tail.setAttribute('y2', y.toFixed(1));
    slot.tail.setAttribute('stroke', color);
    slot.tail.setAttribute('stroke-dasharray', p.isSubagent ? '3 3' : 'none');
    slot.tail.setAttribute('opacity', (opacity * 0.6).toFixed(2));
    slot.halo.setAttribute('cx', x.toFixed(1));
    slot.halo.setAttribute('cy', y.toFixed(1));
    slot.halo.setAttribute('fill', color);
    slot.halo.setAttribute('opacity', (opacity * 0.26).toFixed(2));
    slot.core.setAttribute('cx', x.toFixed(1));
    slot.core.setAttribute('cy', y.toFixed(1));
    slot.core.setAttribute('fill', color);
    slot.core.setAttribute('r', p.isSubagent ? '3.3' : '4.2');
    slot.core.setAttribute('opacity', opacity.toFixed(2));
  }

  for (let i = poolIdx; i < PULSE_POOL_SIZE; i++) {
    const slot = pulsePool[i];
    if (slot.visible) {
      slot.group.setAttribute('display', 'none');
      slot.visible = false;
    }
  }
  pulses = kept;

  // 2. Answer wave on Stop
  if (answerWaveStart > 0 && !reducedMotion) {
    const wt = (perfNow - answerWaveStart) / 1100;
    if (wt >= 1) {
      answerWaveStart = 0;
      answerWaveEl.setAttribute('opacity', '0');
      answerWaveVisible = false;
    } else if (wt >= 0) {
      const we = 1 - Math.pow(1 - wt, 3);
      answerWaveEl.setAttribute('r', (HUB_R + we * (RING_R + 18 - HUB_R)).toFixed(1));
      answerWaveEl.setAttribute('opacity', ((1 - wt) * 0.5).toFixed(2));
      answerWaveVisible = true;
      keepRunning = true;
    } else {
      keepRunning = true;
    }
  } else if (answerWaveVisible) {
    answerWaveEl.setAttribute('opacity', '0');
    answerWaveVisible = false;
  }

  // 3. Station recent touch / selected filter ring (dirty-tracked)
  for (const ng of nodeGroups.values()) {
    const touch = stationLastTouch.get(ng.def.id);
    let nextState = 'idle';
    if (touch && perfNow - touch.ts < 800) {
      const k = 1 - (perfNow - touch.ts) / 800;
      const stroke = touch.error ? '#ef4444' : ng.def.color;
      const sw = (1.4 + k * 2.2).toFixed(2);
      nextState = `t:${stroke}:${sw}`;
      keepRunning = true;
      if (ringStyleState.get(ng.def.id) !== nextState) {
        ng.ring.setAttribute('stroke', stroke);
        ng.ring.setAttribute('stroke-width', sw);
        ringStyleState.set(ng.def.id, nextState);
      }
    } else if (filterStation === ng.def.id) {
      nextState = `f:${ng.def.color}`;
      if (ringStyleState.get(ng.def.id) !== nextState) {
        ng.ring.setAttribute('stroke', ng.def.color);
        ng.ring.setAttribute('stroke-width', '2.4');
        ringStyleState.set(ng.def.id, nextState);
      }
    } else if (ringStyleState.get(ng.def.id) !== 'idle') {
      ng.ring.setAttribute('stroke', 'var(--border)');
      ng.ring.setAttribute('stroke-width', '1.4');
      ringStyleState.set(ng.def.id, 'idle');
    }
  }

  // 4. Fade live link callout pills
  for (const slot of calloutSlots.values()) {
    if (slot.holdUntil === 0) continue;
    keepRunning = true;
    if (perfNow <= slot.holdUntil) {
      slot.group.setAttribute('opacity', '1');
    } else {
      const fadeProgress = (perfNow - slot.holdUntil) / slot.fadeMs;
      if (fadeProgress >= 1) {
        slot.holdUntil = 0;
        slot.group.setAttribute('display', 'none');
      } else {
        slot.group.setAttribute('opacity', (1 - fadeProgress).toFixed(2));
      }
    }
  }

  // 5. Breathing ring around hub while modelActive
  if (snapshot.modelActive) {
    const wave = 0.5 + 0.5 * Math.sin(perfNow / 340);
    hubBreathRing.setAttribute('r', (CTX_R + 4 + wave * 6).toFixed(1));
    hubBreathRing.setAttribute('opacity', (0.16 + wave * 0.34).toFixed(2));
    hubBreathVisible = true;
    keepRunning = true;
  } else if (hubBreathVisible) {
    hubBreathRing.setAttribute('opacity', '0');
    hubBreathVisible = false;
  }
  const hasHubPulse = pulses.some(
    (p) => (p.direction === 'ring' || p.direction === 'switch') && perfNow >= p.startedAt
  );
  if (!hasHubPulse && hubPulseVisible) {
    hubPulseRing.setAttribute('opacity', '0');
    hubPulseVisible = false;
  }

  // 6. Route trail opacity
  for (let i = 0; i < cachedRouteEls.length; i++) {
    const { path, leg, isNewest } = cachedRouteEls[i];
    const age = wallNow - leg.ts;
    if (age > 60_000 || age < -5_000) {
      path.setAttribute('opacity', '0');
      continue;
    }
    keepRunning = true;
    const fade = age <= 40_000 ? 1 : Math.max(0, 1 - (age - 40_000) / 20_000);
    path.setAttribute('opacity', (fade * (isNewest ? 0.6 : 0.3)).toFixed(2));
  }

  // 7. Active call clock arcs (dirty-tracked)
  const activeArr = snapshot.active || [];
  if (activeArr.length > 0) keepRunning = true;
  const oldestByStation = new Map<StationId, number>();
  for (const call of activeArr) {
    const prev = oldestByStation.get(call.station);
    if (prev === undefined || call.startedAt < prev) oldestByStation.set(call.station, call.startedAt);
  }
  for (const [id, arcs] of timerEls.entries()) {
    const startedAt = oldestByStation.get(id);
    if (startedAt === undefined) {
      if (timerArcVisible.get(id)) {
        arcs.inner.setAttribute('opacity', '0');
        arcs.outer.setAttribute('opacity', '0');
        timerArcVisible.set(id, false);
      }
      continue;
    }
    timerArcVisible.set(id, true);
    const elapsed = Math.max(0, wallNow - startedAt);
    const innerRatio = (elapsed % 60_000) / 60_000;
    const outerRatio = Math.min(1, elapsed / 600_000);
    arcs.inner.setAttribute('opacity', '0.92');
    arcs.inner.setAttribute('stroke-dashoffset', (INNER_TIMER_C * (1 - innerRatio)).toFixed(2));
    arcs.outer.setAttribute('opacity', elapsed > 60_000 ? '0.65' : '0.25');
    arcs.outer.setAttribute('stroke-dashoffset', (OUTER_TIMER_C * (1 - outerRatio)).toFixed(2));
  }

  // 8. Multi-dot orbit around Agents station (dirty-tracked)
  const subCount = Math.min(MAX_ORBIT_DOTS, snapshot.activeSubagents || 0);
  if (subCount > 0) {
    subOrbitVisible = true;
    keepRunning = true;
    subOrbitRing.setAttribute('opacity', '0.45');
    const baseAngle = (perfNow / 560) % (Math.PI * 2);
    for (let i = 0; i < MAX_ORBIT_DOTS; i++) {
      const dot = subOrbitDots[i];
      if (i < subCount) {
        const a = baseAngle + (i * Math.PI * 2) / subCount;
        dot.setAttribute('opacity', '0.95');
        dot.setAttribute('cx', (agentsPos.x + Math.cos(a) * 20).toFixed(1));
        dot.setAttribute('cy', (agentsPos.y + Math.sin(a) * 20).toFixed(1));
      } else {
        dot.setAttribute('opacity', '0');
      }
    }
  } else if (subOrbitVisible) {
    subOrbitRing.setAttribute('opacity', '0');
    for (let i = 0; i < MAX_ORBIT_DOTS; i++) subOrbitDots[i].setAttribute('opacity', '0');
    subOrbitVisible = false;
  }

  // 9. Live elapsed timers throttled to 10fps (no querySelector!)
  if (perfNow - lastTimerTickMs >= 100 && activeArr.length > 0) {
    lastTimerTickMs = perfNow;
    if (liveOldestEl) {
      let oldest = activeArr[0];
      for (const c of activeArr) {
        if (c.startedAt < oldest.startedAt) oldest = c;
      }
      const elapsed = Math.max(0, wallNow - oldest.startedAt);
      const verb = oldest.verb && oldest.verb !== oldest.target ? `${oldest.verb} ` : '';
      liveOldestEl.textContent = `● ${verb}${oldest.target} · ${fmtDuration(elapsed)}`;
    }
    for (const item of runningDurEls.values()) {
      item.el.textContent = fmtDuration(Math.max(0, wallNow - item.startedAt));
    }
  }

  if (keepRunning) {
    rafId = requestAnimationFrame(tick);
  }
}

// ---------- Wire MCP App SDK ----------
const app = new App({ name: 'Lot Map', version: '0.1.0' }, {});

function applyHostContext(
  ctx:
    | { theme?: string; styles?: { variables?: Record<string, string | undefined> } }
    | undefined
) {
  if (!ctx) return;
  if (ctx.theme) {
    applyDocumentTheme(ctx.theme as 'light' | 'dark');
    document.documentElement.setAttribute('data-theme', ctx.theme);
  }
  if (ctx.styles?.variables) {
    applyHostStyleVariables(ctx.styles.variables);
  }
}

app.ontoolresult = (result) => {
  const sc = result?.structuredContent as unknown as Snapshot | undefined;
  if (sc && typeof sc === 'object') ingestSnapshot(sc, true);
};
app.onhostcontextchanged = (ctx) => applyHostContext(ctx);

function scheduleNextPoll() {
  if (pollTimerId !== null) {
    window.clearTimeout(pollTimerId);
    pollTimerId = null;
  }
  if (!liveConnected || document.hidden) return;
  const perfNow = performance.now();
  const isBusy =
    (snapshot.active && snapshot.active.length > 0) ||
    Boolean(snapshot.modelActive) ||
    (snapshot.activeSubagents || 0) > 0 ||
    pulses.length > 0;
  const delay = isBusy
    ? 220
    : perfNow - lastActivityPerf < 5000
    ? 600
    : 1200;
  pollTimerId = window.setTimeout(() => {
    void pollServer();
  }, delay);
}

async function pollServer() {
  if (!liveConnected || pollInFlight || document.hidden) return;
  pollInFlight = true;
  try {
    const args: Record<string, unknown> = { conversationId: selectedSessionId || 'all' };
    if (initializedFeed && lastSeenSeq > 0) {
      args.sinceSeq = lastSeenSeq;
    }
    const res = await app.callServerTool({
      name: 'poll_lot_map',
      arguments: args,
    });
    if (res?.structuredContent) {
      ingestSnapshot(res.structuredContent as unknown as Snapshot, true);
    }
  } catch {
    // ignore transient poll errors
  } finally {
    pollInFlight = false;
    scheduleNextPoll();
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (pollTimerId !== null) {
      window.clearTimeout(pollTimerId);
      pollTimerId = null;
    }
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  } else {
    if (liveConnected) {
      void pollServer();
    }
    ensureAnimating();
  }
});

// Lightweight relative-age refresh (every 5s, never rebuilds the feed DOM)
window.setInterval(() => {
  if (document.hidden) return;
  const now = Date.now() + serverClockOffset;
  const ageEls = feedList.querySelectorAll('[data-ts]');
  for (let i = 0; i < ageEls.length; i++) {
    const node = ageEls[i] as HTMLElement;
    const ts = Number(node.dataset.ts);
    if (ts > 0) node.textContent = fmtAge(ts, now, lang);
  }
}, 5000);

langBtn.addEventListener('click', () => {
  lang = lang === 'en' ? 'ru' : 'en';
  lastStaticKey = '';
  lastStatsKey = '';
  lastTimeBarKey = '';
  lastAnomaliesKey = '';
  lastFeedKey = '';
  applyLangText();
  savePrefs({ lang });
});

sessionSelect.addEventListener('change', () => {
  selectedSessionId = sessionSelect.value || 'all';
  clearVisualState();
  void pollServer();
});

clearBtn.addEventListener('click', async () => {
  if (!liveConnected) return;
  try {
    const res = await app.callServerTool({
      name: 'reset_lot_map',
      arguments: { conversationId: selectedSessionId || 'all' },
    });
    clearVisualState();
    if (res?.structuredContent) {
      ingestSnapshot(res.structuredContent as unknown as Snapshot, false);
    }
  } catch {
    // ignore
  }
});

document.addEventListener('keydown', (e) => {
  const target = e.target as HTMLElement | null;
  const tag = target?.tagName || '';
  const inField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  if (inField) {
    if (e.key === 'Escape') {
      if (target === feedSearchInput && feedSearchInput.value) {
        feedSearchInput.value = '';
        feedSearchQuery = '';
        renderFeed();
      }
      target?.blur();
    }
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === '/') {
    e.preventDefault();
    feedSearchInput.focus();
  } else if (e.key === 'Escape') {
    if (feedSearchQuery || filterStation || filterErrorsOnly) {
      feedSearchQuery = '';
      feedSearchInput.value = '';
      filterStation = '';
      filterErrorsOnly = false;
      renderStaticMap();
      renderFeed();
      ensureAnimating();
    }
  } else if (e.code === 'KeyI') {
    infoBtn.click();
  } else if (e.key === '?') {
    legendBtn.click();
  } else if (e.key === '+' || e.key === '=') {
    zoomIdx = Math.min(ZOOM_LEVELS.length - 1, zoomIdx + 1);
    applyZoom();
    savePrefs({ zoomIdx });
  } else if (e.key === '-') {
    zoomIdx = Math.max(0, zoomIdx - 1);
    applyZoom();
    savePrefs({ zoomIdx });
  } else if (e.key === '0') {
    zoomIdx = 2;
    applyZoom();
    savePrefs({ zoomIdx });
  }
});

applyLangText();
applyZoom();
ensureAnimating();

app
  .connect()
  .then(() => {
    liveConnected = true;
    canUpdateModelContext = Boolean(app.getHostCapabilities()?.updateModelContext);
    statusDot.classList.add('live');
    applyHostContext(app.getHostContext());
    void pollServer();
  })
  .catch(() => {
    liveConnected = false;
  });
