<div align="center">

<img src="assets/logo.svg" alt="Lot Map logo" width="64" height="64" />

# Lot Map for Antigravity

**English** | [Русский](README.ru.md)

[![CI](https://github.com/myvlink/lot-map-antigravity/actions/workflows/ci.yml/badge.svg)](https://github.com/myvlink/lot-map-antigravity/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Platform: Antigravity](https://img.shields.io/badge/Platform-Antigravity-2ea44f.svg)](https://github.com/myvlink/lot-map-antigravity)
[![Protocol: MCP App](https://img.shields.io/badge/Protocol-MCP%20App-6f42c1.svg)](https://github.com/modelcontextprotocol/ext-apps)
[![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933.svg)](https://nodejs.org/)

A live radial activity map of agent work in the Antigravity side pane (`aux_pane`) and left sidebar (`global`) — showing tool calls, model steps, context fill, prompt cache efficiency, and recent route without exposing sensitive content.

![Lot Map for Antigravity — live demo](docs/screenshots/lot-map-demo.gif)

</div>

---

## Installation

Requires **Node.js** and **git**. The prebuilt single-file UI bundle (`dist/app.html`) is included, so only runtime dependencies need to be installed.

### Quick install (1 command)

**macOS / Linux:**

```bash
curl -fsSL https://raw.githubusercontent.com/myvlink/lot-map-antigravity/main/install.sh | bash
```

**Windows (PowerShell):**

```powershell
irm https://raw.githubusercontent.com/myvlink/lot-map-antigravity/main/install.ps1 | iex
```

*(Running the same command again updates an existing installation.)*

### Manual install

**macOS / Linux:**

```bash
git clone https://github.com/myvlink/lot-map-antigravity.git ~/.gemini/config/plugins/lot-map
cd ~/.gemini/config/plugins/lot-map
npm ci --omit=dev
```

**Windows (PowerShell):**

```powershell
git clone https://github.com/myvlink/lot-map-antigravity.git "$env:USERPROFILE\.gemini\config\plugins\lot-map"
cd "$env:USERPROFILE\.gemini\config\plugins\lot-map"
npm ci --omit=dev
```

Restart Antigravity (or refresh Plugins) if the plugin does not appear immediately in the side pane or sidebar.

## Opening the map

- **Side pane:** click **+** → **Lot Map**
- **Left sidebar:** click **Lot Map**
- **Chat prompt:** ask the agent `Open Lot Map`

## Features

- **10 native Antigravity stations** arranged around a dual-core **Plan / Exec** Orchestrator hub with a live context fill ring and 4 MCP server indicator dots.
- **Info column:** Models & Context (with prompt cache hit ratio and cached token savings), Used this session, Subagents, Plugins, and Hooks & MCP.
- **Adaptive *Recent calls*:** pinned running rows, folded consecutive calls, expandable error reasons & sanitized `run_command` output with one-click copy (`📋`), quick text search, station/error filters, click-to-open files, and `↗ Chat` diagnostics.
- **One-click Markdown summary:** click **Summary** in the toolbar to copy a clean Markdown report of models, context fill, cache hit ratio, station breakdown, and anomalies.
- **Performance & polish:** incremental tail-reading, `sinceSeq` short-circuiting (`{ unchanged: true }`), delta `feed` delivery, dirty-key DOM rendering, on-demand `requestAnimationFrame`, and full background pause via `visibilitychange`.

### 10 Native Stations

| Station | What it tracks |
| :--- | :--- |
| **Model** | Primary LLM & dual-core **Plan / Exec** Orchestrator steps, context fill ring |
| **You** | User prompts and turns entering the session |
| **Files** | File reads, searches, edits, and writes (basenames only — no full paths or contents) |
| **Shell** | Terminal commands, exit codes, and sanitized output previews |
| **Network** | Web searches and external fetches (hostname only — no URL queries or tokens) |
| **Browser** | Interactive browser subagent activity |
| **Agents** | Subagent spawns, active runs, and inter-agent messages |
| **Skills** | Skill activations and documentation reads |
| **Memory** | Artifact and transcript/context operations |
| **MCP** | Calls to connected MCP servers with 4 live server indicator dots |

## Themes & Localization

Switch instantly between **English** and **Russian**, pick from **4 theme skins** (`Default`, `Night Sky`, `Amber`, `Mono`), enable a transparent background, adjust zoom (`75%`–`145%`), toggle `Full (1M)` / `Compact (200k)` context ring scaling, or enable reduced motion. Preferences are persisted to `$PLUGIN_DATA/prefs.json`.

![Lot Map for Antigravity — English UI (Default theme)](docs/screenshots/lot-map-en.png)

![Lot Map for Antigravity — Russian UI (Night Sky theme)](docs/screenshots/lot-map-ru.png)

## Architecture

```mermaid
flowchart LR
    A["Antigravity Lifecycle Hooks\n(SessionStart / Pre-PostToolUse / Stop)"] --> B["bin/hook.mjs\n(Fail-open sanitizer)"]
    B -->|"Strips paths, secrets,\nqueries & contents"| C[("$PLUGIN_DATA/\nevents.jsonl")]
    C -->|"Incremental tail-read\n& delta feed"| D["bin/server.mjs\n(MCP App Server)"]
    D -->|"open_lot_map\npoll_lot_map (sinceSeq)"| E["dist/app.html\n(Side Pane / Sidebar UI)"]
    E -->|"save_lot_map_prefs"| F[("$PLUGIN_DATA/\nprefs.json")]
```

1. **Lifecycle hooks** (`hooks.json` → `bin/hook.mjs`): observe `SessionStart`, `PreInvocation`, `PostInvocation`, `PreToolUse`, `PostToolUse`, and `Stop`. Hooks always emit `{}` and exit `0` (fail-open). Log rotation runs on `Stop`, transcript path recording runs on `SessionStart`/`PreInvocation`/`run_command`, and context token reads run on `PreInvocation`/`PostInvocation`/`Stop`.
2. **MCP App server** (`bin/server.mjs` + `dist/app.html`): exposes `open_lot_map` (`aux_pane` and `global` entrypoints) and app-only `poll_lot_map`, `reset_lot_map`, and `save_lot_map_prefs` tools (hidden from the model). Uses incremental tail-reading of `events.jsonl`, snapshot caching, `sinceSeq` short-circuiting (`{ unchanged: true }`) and delta `feed` delivery, 60s content-versioned plugin inventory cache, and in-memory `app.html` caching.

## Privacy & Security

- **Local only:** all events stay in `$PLUGIN_DATA/events.jsonl` on your machine — nothing is transmitted externally.
- **Sanitized at write time:** file contents, full absolute paths, CLI arguments, URL userinfo/paths/queries, ANSI codes, and secrets/tokens are stripped before persisting.
- **Fail-open hooks:** hook failures never block or interrupt your agent session.

## Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `/` | Focus *Recent calls* search |
| `Esc` | Clear search / station / error filters |
| `I` | Toggle **Info** panel |
| `?` | Toggle **Legend** |
| `+` / `-` / `0` | Zoom in / out / reset to `100%` |

## Development

```bash
npm ci          # install runtime + dev dependencies
npm run build   # bundles ui/src/main.ts into single-file dist/app.html
npm test        # runs privacy, hook contract, incremental tail-read, and MCP integration tests
```

## License & Credits

- **License:** MIT — see [LICENSE](LICENSE).
- **Inspired by:** [alexeyw/lot-map](https://github.com/alexeyw/lot-map) and the original [Habr article](https://habr.com/ru/articles/1110470/).
