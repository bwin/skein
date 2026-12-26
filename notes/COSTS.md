# Spend ledger

Claude usage spent building this spike. `total_cost_usd` is cumulative per session, so a
session's cost is its **last** `result`, never the sum of turns.

| Phase | What it bought | Cost |
|---|---|---|
| Capture / findings | 17 fixtures (concurrency, depth, background, permissions) + 2 uncaptured flag probes | $12.00 |
| v0 build QA | replay-only UI; no model turns | $0.00 |
| v1 build QA | builder's two real live sessions (no-tool, Read) | ~$1.50 |
| v1 verification | live run: no-tool turn $0.300 + subagent fork $0.900 | $1.20 |
| v2 build QA | builder's session-shell QA: one new-session prompt | $0.60 |
| v2 verification | imports/attaches $0; one new-session prompt $0.300 | $0.30 |
| v3 build/verify | Electron shell, standalone serve, no model prompts | $0.00 |
| Queue probe | 2 real sessions: mid-turn queue + interrupt | $1.00 |
| Mock gallery | design gallery, typed fixtures; no model calls | $0.00 |
| URL session state | `?session=<id>` sync; no model calls | $0.00 |
| Command palette | Ctrl+K commands + fuzzy sessions; no model calls | $0.00 |
| Right-align USER label | CSS only | $0.00 |
| Session hotkeys | hold-Ctrl multi-digit switch; no model calls | $0.00 |
| Model/context probe | 2 real turns; `/context` probes $0 | $0.50 |
| Draft new session | one create + one send; QA of create/discard paths $0 | $0.10 |
| Attachments wire probe | image, inline document, text+path/Read; malformed frame $0 | $0.15 |
| Usage `/usage` probe | local command; structured usage_report | $0.00 |
| Model/effort/control probes | `/model`, `/effort`, `get_settings`, `get_usage`, `apply_flag_settings` | $0.00 |
| Layout / settings / effort | pane resize, settings E, effort control; no model turns | $0.00 |
| Local STT exploration | Kroko/sherpa PoC, Parakeet/Nemotron comparison; no cloud, no model turns | $0.00 |
| Transcript minimap mock | sublime/blocks gutter map; local Chromium only | $0.00 |
| Loaders + columns motion | nine thread loaders + tileable columns canvas/exports; local Chromium/ffmpeg | $0.00 |
| Local dictation spike | Kroko `utilityProcess`, narrow preload, PTT; fixture + synthetic-mic Playwright | $0.00 |
| Per-task stop live test | haiku subagent, `stop_task`, parent continued; exact `$0.0100000` | $0.01 |
| **Total known** | | **$17.36** |

Notes:

- Capture total: $11.000 for the 17 fixtures (last result per session) + $1.000 for two
  `claude -p "hello"` flag probes.
- The `permission-timeout` capture produced no `result` and is unpriced.
- Two probes aborted by a server restart may have incurred partial cost; not measurable.
- Replay, build, API, permission-server, session import and attach checks cost $0.
- The v2 build QA session's `cost-state` was lost when the dev server restarted; its result
  event reported $0.600000. That row may show “—” in the app until the session is continued.
- Model/context probe exact total: $0.5000000 (turn A $0.4900000, turn B $0.0100000).
  Every `/context` probe was $0.
- Draft new-session QA exact total: $0.1000000 (session `…000000000019`, one prompt). The
  create/discard/failure checks made no model calls.
- Attachments wire probe exact total: $0.1500000 (image $0.0300000, inline document
  $0.0200000, text+path/Read $0.1000000; malformed frame and empty stdin $0). The client
  mechanics probe made no model calls.
