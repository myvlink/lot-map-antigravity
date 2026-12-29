# Lot Map for Antigravity

A live radial activity map of agent work in the side pane (`aux_pane`) and left sidebar (`global`), inspired by [lot-map](https://github.com/alexeyw/lot-map).

## Installation

Requires **Node.js** and **git**. The prebuilt UI bundle (`dist/app.html`) is included, so only runtime dependencies need to be installed.

### macOS / Linux

```bash
git clone https://github.com/myvlink/lot-map-antigravity.git ~/.gemini/config/plugins/lot-map
cd ~/.gemini/config/plugins/lot-map
npm ci --omit=dev
```

### Windows (PowerShell)

```powershell
git clone https://github.com/myvlink/lot-map-antigravity.git "$env:USERPROFILE\.gemini\config\plugins\lot-map"
cd "$env:USERPROFILE\.gemini\config\plugins\lot-map"
npm ci --omit=dev
```

Restart Antigravity (or refresh Plugins) if the plugin does not appear immediately in the side pane or sidebar.

## Architecture

1. **Lifecycle hooks** (`hooks.json` → `bin/hook.mjs`): observe `SessionStart`, `PreInvocation`, `PostInvocation`, `PreToolUse`, `PostToolUse`, and `Stop`. Every event is sanitized (no file contents, full paths, CLI arguments, URL queries, or credentials) and appended to `$PLUGIN_DATA/events.jsonl`. Hooks always emit `{}` and exit `0` (fail-open). Log rotation runs on `Stop`, transcript path recording runs on `SessionStart`/`PreInvocation`/`run_command`, and context token reads run on `PreInvocation`/`PostInvocation`/`Stop`.
2. **MCP App server** (`bin/server.mjs` + `dist/app.html`): exposes `open_lot_map` (`aux_pane` and `global` entrypoints) and app-only `poll_lot_map`, `reset_lot_map`, and `save_lot_map_prefs` tools (hidden from the model). Uses incremental tail-reading of `events.jsonl`, snapshot caching, `sinceSeq` short-circuiting (`{ unchanged: true }`) and delta `feed` delivery, 60s content-versioned plugin inventory cache, and in-memory `app.html` caching.

## Features

- **10 native Antigravity stations**: `Model` (dual-core **Plan / Exec** Orchestrator hub with context fill ring), `You`, `Files`, `Shell`, `Network`, `Browser`, `Agents`, `Skills`, `Memory`, and **`MCP`** (with 4 live server indicator dots).
- **Info column**: Models & Context (with prompt cache hit ratio and cached token savings), Used this session, Subagents, Plugins, and Hooks & MCP.
- **Adaptive *Recent calls***: pinned running rows, folded consecutive calls, expandable error reasons & sanitized `run_command` output with one-click copy (`📋`), quick text search, station/error filters, click-to-open files, and `↗ Chat` diagnostics.
- **Customization & performance**: English/Russian toggle, 4 theme skins, transparent background, zoom (`75%`–`145%`), `Full (1M)` / `Compact (200k)` context ring, reduced motion, persistent `prefs.json`, adaptive polling, dirty-key DOM rendering, on-demand `requestAnimationFrame`, and full background pause via `visibilitychange`.

## Keyboard shortcuts

- `/` — focus *Recent calls* search
- `Esc` — clear search / station / error filters
- `I` — toggle **Info** panel
- `?` — toggle **Legend**
- `+` / `-` / `0` — zoom in / out / reset to `100%`

## Opening the map

- Side pane: click **+** → **Lot Map**
- Left sidebar: click **Lot Map**
- Or ask the agent: `Open Lot Map`

## Development

```bash
npm ci          # install runtime + dev dependencies
npm run build   # bundles ui/src/main.ts into single-file dist/app.html
npm test        # runs privacy, hook contract, incremental tail-read, and MCP integration tests
```

## License

MIT — see [LICENSE](LICENSE). Inspired by [alexeyw/lot-map](https://github.com/alexeyw/lot-map).
