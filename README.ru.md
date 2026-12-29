<div align="center">

<img src="assets/logo.svg" alt="Логотип Lot Map" width="64" height="64" />

# Lot Map для Antigravity

[English](README.md) | **Русский**

[![CI](https://github.com/myvlink/lot-map-antigravity/actions/workflows/ci.yml/badge.svg)](https://github.com/myvlink/lot-map-antigravity/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Platform: Antigravity](https://img.shields.io/badge/Platform-Antigravity-2ea44f.svg)](https://github.com/myvlink/lot-map-antigravity)
[![Protocol: MCP App](https://img.shields.io/badge/Protocol-MCP%20App-6f42c1.svg)](https://github.com/modelcontextprotocol/ext-apps)
[![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933.svg)](https://nodejs.org/)

Живая радиальная карта активности агента в боковой панели (`aux_pane`) и левом сайдбаре (`global`) Antigravity: вызовы инструментов, шаги моделей, заполнение контекста, попадание в кэш промптов и маршрут работы без раскрытия чувствительных данных.

![Lot Map для Antigravity — живая демонстрация](docs/screenshots/lot-map-demo.gif)

</div>

---

## Установка

Потребуются **Node.js** и **git**. Готовый однофайловый UI-бандл (`dist/app.html`) уже включён в репозиторий, поэтому нужно установить только runtime-зависимости.

### Быстрая установка (в 1 команду)

**macOS / Linux:**

```bash
curl -fsSL https://raw.githubusercontent.com/myvlink/lot-map-antigravity/main/install.sh | bash
```

**Windows (PowerShell):**

```powershell
irm https://raw.githubusercontent.com/myvlink/lot-map-antigravity/main/install.ps1 | iex
```

*(Повторный запуск обновляет уже установленный плагин.)*

### Ручная установка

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

Перезапустите Antigravity (или обновите список плагинов), если плагин не появился сразу в боковой панели или сайдбаре.

## Как открыть карту

- **Боковая панель:** нажмите **+** → **Lot Map**
- **Левый сайдбар:** нажмите **Lot Map**
- **В чате:** попросите агента `Open Lot Map`

## Возможности

- **10 нативных станций Antigravity** вокруг двухъядерного хаба **План / Код** (Orchestrator) с кольцом заполнения контекста и 4 индикаторами MCP-серверов.
- **Колонка «Инфо»:** модели и контекст (с долей попаданий в кэш и экономией токенов), использованные в сессии скиллы/MCP, субагенты, плагины, хуки и MCP-серверы.
- **Адаптивная лента *Последние вызовы*:** закреплённые активные строки, группировка повторяющихся вызовов, раскрываемые причины ошибок и очищенный вывод `run_command` с копированием в один клик (`📋`), быстрый поиск, фильтры по станциям/ошибкам, переход к файлам и диагностика `↗ В чат`.
- **Экспорт сводки в Markdown:** кнопка **Отчёт** в тулбаре копирует готовую сводку сессии (модели, заполнение контекста, попадание в кэш, таблица по станциям и аномалии).
- **Производительность:** инкрементальное дочитывание лога (`tail-read`), пропуск обновлений по `sinceSeq` (`{ unchanged: true }`), дельта-доставка `feed`, выборочное обновление DOM по ключам, `requestAnimationFrame` по требованию и полная пауза в фоне через `visibilitychange`.

### 10 станций Antigravity

| Станция | Что отслеживает |
| :--- | :--- |
| **Модель** | Основная LLM и двухъядерный Orchestrator (**План / Код**), кольцо контекста |
| **Вы** | Запросы пользователя и начало новых ходов |
| **Файлы** | Чтение, поиск, редактирование и запись файлов (только имена файлов, без полных путей и содержимого) |
| **Терминал** | Команды оболочки, коды возврата и очищенный превью-вывод |
| **Сеть** | Веб-поиск и внешние запросы (только домен — без query-параметров и токенов) |
| **Браузер** | Активность браузерного субагента |
| **Агенты** | Запуск субагентов, активные задачи и обмен сообщениями между агентами |
| **Скиллы** | Активация скиллов и чтение их инструкций |
| **Память** | Операции с артефактами, транскриптом и контекстом |
| **MCP** | Вызовы подключённых MCP-серверов с 4 живыми индикаторами |

## Темы и локализация

Моментальное переключение между **русским** и **английским** языками, **4 темы оформления** (`Default`, `Night Sky`, `Amber`, `Mono`), прозрачный фон, масштаб (`75%`–`145%`), режим кольца контекста `Полный (1M)` / `Компактный (200k)` и режим уменьшенной анимации. Настройки сохраняются в `$PLUGIN_DATA/prefs.json`.

![Lot Map для Antigravity — русский интерфейс (тема Night Sky)](docs/screenshots/lot-map-ru.png)

![Lot Map для Antigravity — английский интерфейс (тема Default)](docs/screenshots/lot-map-en.png)

## Архитектура

```mermaid
flowchart LR
    A["Хуки жизненного цикла Antigravity\n(SessionStart / Pre-PostToolUse / Stop)"] --> B["bin/hook.mjs\n(Fail-open санитайзер)"]
    B -->|"Удаляет пути, секреты,\nquery и содержимое"| C[("$PLUGIN_DATA/\nevents.jsonl")]
    C -->|"Инкрементальный tail-read\nи дельта-лента"| D["bin/server.mjs\n(MCP App сервер)"]
    D -->|"open_lot_map\npoll_lot_map (sinceSeq)"| E["dist/app.html\n(UI в боковой панели)"]
    E -->|"save_lot_map_prefs"| F[("$PLUGIN_DATA/\nprefs.json")]
```

1. **Хуки жизненного цикла** (`hooks.json` → `bin/hook.mjs`): слушают `SessionStart`, `PreInvocation`, `PostInvocation`, `PreToolUse`, `PostToolUse` и `Stop`. Всегда возвращают `{}` и завершаются с кодом `0` (fail-open). Ротация лога выполняется на `Stop`, фиксация пути к транскрипту — на `SessionStart`/`PreInvocation`/`run_command`, чтение токенов контекста — на `PreInvocation`/`PostInvocation`/`Stop`.
2. **MCP App сервер** (`bin/server.mjs` + `dist/app.html`): предоставляет `open_lot_map` (точки входа `aux_pane` и `global`) и внутренние инструменты UI `poll_lot_map`, `reset_lot_map` и `save_lot_map_prefs` (скрыты от модели). Использует инкрементальное дочитывание `events.jsonl`, кэш снимка, проверку `sinceSeq` (`{ unchanged: true }`), дельта-доставку `feed`, 60-секундный кэш списка плагинов и хранение `app.html` в памяти.

## Приватность и безопасность

- **Только локально:** все события хранятся в `$PLUGIN_DATA/events.jsonl` на вашем компьютере и никуда не отправляются.
- **Очистка на этапе записи:** содержимое файлов, абсолютные пути, аргументы CLI, userinfo/пути/query-строки URL, ANSI-коды и токены/секреты вырезаются до сохранения.
- **Fail-open хуки:** ошибки хука никогда не блокируют и не прерывают сессию агента.

## Горячие клавиши

| Клавиша | Действие |
| :--- | :--- |
| `/` | Фокус на поиск в *Последних вызовах* |
| `Esc` | Сбросить поиск / фильтры по станциям и ошибкам |
| `I` | Показать / скрыть панель **Инфо** |
| `?` | Показать / скрыть **Легенду** |
| `+` / `-` / `0` | Увеличить / уменьшить / сбросить масштаб к `100%` |

## Разработка и тестирование

```bash
npm ci          # установка runtime- и dev-зависимостей
npm run build   # сборка ui/src/main.ts в однофайловый dist/app.html
npm test        # тесты приватности, контракта хуков, tail-read и MCP-интеграции
```

## Лицензия и благодарности

- **Лицензия:** MIT — см. [LICENSE](LICENSE).
- **Вдохновлено:** [alexeyw/lot-map](https://github.com/alexeyw/lot-map) и [статьёй на Хабре](https://habr.com/ru/articles/1110470/).
