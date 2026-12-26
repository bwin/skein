<!-- report: {"title":"Slash commands & MCP — full discovery notes","blurb":"The source-backed report behind the browser version: command matrix, MCP config scopes and transports, auth, control requests, security risks and a hybrid recommendation.","tags":["slash commands","MCP","CLI","discovery","notes"]} -->
# Slash commands & MCP management — discovery report

**Date:** 2 December 2026  
**CLI:** `claude.exe` **2.1.327** (`Claude Code 2.1.327.0`), Windows  
**Scope:** read-only discovery. No app code, `TODO.md`, brand prototypes, or real MCP configs were changed.  
**Probe spend:** **$0.27** — one probe accidentally started a model turn. See [Spend disclosure](#spend-disclosure). All other probes were $0 local commands or control requests.

---

## Executive summary

1. **Slash commands are already intercepted by the CLI, not by Skein.** The composer sends every message through `/send` → `registry.send` → `LiveSession.send`, which writes a normal user frame. If the text resolves to a command in the CLI's session command set, the CLI runs it locally or expands it as a prompt/skill. If it does not resolve, the CLI sends it to the model as an ordinary prompt. There is no app-side registry, parser, interceptor, or `/` autocomplete.

2. **Local commands emit structured events, but Skein ignores them.** `/context` emits `context_usage`; `/usage` emits `usage_report`; `/mcp`, `/effort`, `/config`, etc. emit `local_command_run` / `local_command_source` and a `result.local_command`. The transcript renderer treats all of this as ordinary assistant markdown. The structured data is never used.

3. **The CLI exposes a complete command catalog in the `initialize` control response that Skein already requests and discards.** In 2.1.327 the response contains `commands` (139 entries, 55 `builtin`, with `description`, `argumentHint`, `aliases`, `builtin`), `models` (14 entries with `supportedEffortLevels`), `agents`, `available_output_styles`, `account`, `capabilities`, and `claude_code_version` — 66 KB in this account. `init.slash_commands` is names-only and varies with account/plugins/cwd (139 here, 55 in a clean config, 48 in an empty temp config). **Use `initialize.commands`, not a hardcoded list or `init.slash_commands` alone.**

4. **`/mcp` is text-only in print mode by design.** `claude -p "/mcp"` returns a summary string and `local_command:"mcp"`; it does **not** include a structured server array. The CLI summary is also dominated by plugin and claude.ai connectors (38 + 2 of the 40 in our fixture), not by user config. The app can get a real list from `init.mcp_servers` (name/status/source) and full details from the **`mcp_status` control request** (`{mcpServers:[...]}` with status, config, transport, scope, source, tools, error, serverInfo).

5. **Persistent MCP writes are the hard part.** `mcp_status` and `mcp_toggle` work over the same control channel as `get_settings` (tested); `mcp_reconnect` and the auth controls (`mcp_authenticate`, `mcp_oauth_callback_url`, `mcp_clear_auth`) are present in the CLI schema but not all exercised. `mcp_set_servers` adds/removes **session-only** servers and does not write config. Persistent add/remove still needs `claude mcp add/add-json/remove` or a direct config write. `claude mcp list/get` are human-text, health-checking, slow (up to 30 s per failing stdio server), and print secrets (`Environment:`, `Headers:`), so they are not suitable for the UI.

6. **Security finding: `claude -p` auto-loads project `.mcp.json` servers without approval.** The docs say so, and our temp probe confirmed it with `hasTrustDialogAccepted:false`: a project-scoped stdio server connected in a print-mode session. Any repo with `.mcp.json` can therefore run local commands when a Skein session starts. This needs an explicit consent/warning path before the MCP manager ships.

7. **Recommendation: hybrid, read-only first.**
   - **Registry:** capture `initialize.commands`/`models`; build a strict composer interceptor with four outcomes: app-native, CLI-local pass-through, prompt/skill (confirm), terminal-only/unknown (block + terminal escape).
   - **MCP read:** merge `init.mcp_servers` (fast first paint) with `mcp_status` (details/tools/status) and config files (editable scope/definitions). Redact secrets server-side.
   - **MCP actions:** `mcp_toggle`, `mcp_reconnect`, `mcp_authenticate`/`mcp_oauth_callback_url`, `mcp_clear_auth`.
   - **MCP persistence:** `claude mcp add-json -` / `remove` only when the session is idle; restart/resume to apply. Defer in-place edit; remove+add deletes OAuth tokens.
   - **Never** auto-run untrusted project servers; add a consent sheet before the first session in a project with `.mcp.json`.

---

## Spend disclosure

The instruction was **$0 model spend**. One probe violated it:

```powershell
claude -p "/todos" --output-format json `
  --strict-mcp-config --mcp-config '{"mcpServers":{}}'
```

Result (CLI-reported):

```json
{
  "cmd": "/todos",
  "subtype": "success",
  "num_turns": 2,
  "total_cost_usd": 0.27,
  "usage": {
    "input_tokens": 3,
    "output_tokens": 280,
    "cache_read_input_tokens": 41000,
    "cache_creation_input_tokens": 15000
  }
}
```

`/todos` is not a command in 2.1.327, so it fell through to the model as a prompt; the model replied that it was not installed. **This is itself the most important slash-command finding:** an unknown or removed slash command is a paid model turn, not a harmless no-op. No further model-turn probes were run after this. All other command probes were local and reported `total_cost_usd: 0`; the `claude mcp` probes make no model calls.

---

## 1. Current app path

### 1.1 Send path (plain text, no slash handling)

| Layer | File | Behavior |
|---|---|---|
| Composer | `app/src/components/Composer.tsx` | `submit()` calls `onSend(text, tray.readyIds)`; Enter sends. No `/` detection, registry, parsing, or interception. |
| Session view | `app/src/components/SessionView.tsx` | `onSend={(text, attachmentIds) => send(session.id, text, attachmentIds)}`. |
| HTTP | `app/server/sessions-http.mjs` | `POST /api/sessions/:id/send` reads `body.text` and `body.attachments`, then `registry.send(id, text, content)`. |
| Registry | `app/server/session-registry.mjs` | `send()` validates non-empty text, attaches/spawns, calls `record.live.send(prompt, content)`. |
| Live session | `app/server/live-session.mjs` | `send()` builds `content:[{type:'text',text:prompt}]`, validates blocks, writes `{type:'user',message:{role:'user',content}}` to stdin, and pushes a local user echo. |

Spawn shape (2.1.327):

```text
claude -p --input-format stream-json --output-format stream-json --verbose
  --include-partial-messages --forward-subagent-text
  --permission-mode <mode> [--resume <id> | --session-id <uuid>]
  [--model <model>] [--effort <level>]
```

There is no `--strict-mcp-config`, `--mcp-config`, `--setting-sources`, or `--await-initialize` in the app's spawn.

### 1.2 Control channel already present

`LiveSession.requestControl()` writes `{type:'control_request', request_id, request}` and resolves the matching `control_response`. The app already uses:

- `initialize` with `perTaskStopAffordance:true` (in `declarePerTaskStop()`);
- `get_settings`;
- `apply_flag_settings` (`effortLevel`);
- `stop_task`;
- `interrupt`.

The `initialize` response is resolved and then **discarded** (`declarePerTaskStop()` only reads success). That response is the command/model catalog. This is the lowest-risk place to add the registry.

### 1.3 Rendering

`app/src/model.ts` handles `assistant` text as normal assistant text; it has no branch for `message.model === '<synthetic>'`, `local_command_run`, `local_command_source`, `context_usage`, or `usage_report`. `ResultEvent` has an optional `local_command` field in `app/src/types.ts`, but it is not rendered. So:

- `/context` → the markdown report appears as a normal assistant message; `context_usage` is dropped.
- `/usage` → the markdown report appears; `usage_report` is dropped.
- `/mcp` → the summary string appears; no server list.
- `/effort status` → one line of assistant text.
- A refused TUI command (`/help`, `/status`, `/permissions`, `/vim`) → the "isn't available in this environment" string appears as assistant text.

### 1.4 Model catalog is probed the hard way

`app/server/models-catalog.mjs` spawns one `claude -p "/model"` per alias and parses text. In 2.1.327, `initialize` returns 14 model entries with `displayName`, `resolvedModel`, `supportsEffort`, and `supportedEffortLevels`. The per-alias probes are $0 but slow and redundant now; this is a related cleanup, not required for #12.

### 1.5 MCP state is not represented at all

`init.mcp_servers` (40 rows in the baseline fixture) and `init.mcp_server_errors` are stored only as raw events. No UI, no status, no config, no actions. The only MCP output a user sees is the `/mcp` text summary when they type it.

---

## 2. How slash commands behave in stream-json/print mode

### 2.1 The four paths

| Path | What the CLI does | Events / result | App today |
|---|---|---|---|
| **CLI local** | Intercepts a known local command (`/context`, `/usage`, `/mcp`, `/effort status`, `/config key=value`, `/model <arg>`, `/fast on or off`, `/output-style <style>`). No model call. | `assistant` with `message.model:"<synthetic>"`, `local_command_run`, `local_command_source`; optional `context_usage` / `usage_report`; `result.local_command`; `num_turns:0`; zero usage. | Renders the text/markdown as a normal assistant message. |
| **Prompt / skill** | Expands a user-invocable skill, custom command, or builtin prompt command (`/init`, `/review`, `/security-review`, `/compact`, `/doctor`, plugin skills). | Normal assistant/tool/result stream with usage and cost. | Renders normally; user may not realize it will cost. |
| **Terminal UI, known but unavailable** | Refuses in print mode with a text result, e.g. `/help isn't available in this environment.` No model call. | `result` text, `num_turns:0`, $0, no `local_command`. | Renders the refusal as assistant text. |
| **Unknown / removed** | No command match; sends the text to the model as an ordinary prompt. | Normal model turn; `num_turns ≥ 1`; cost. | **Sends it and pays.** Proven with `/todos`. |

### 2.2 What `local_command` events look like

From `notes/MODEL-CONTEXT-NOTES.md` (`/context`) and this probe (`/mcp`, `/effort status`, `/config`):

```json
// assistant (synthetic)
{
  "type": "assistant",
  "message": { "model": "<synthetic>", "content": [...] },
  "local_command_run": { "command": "context", "args": "" },
  "local_command_source": "<local-command-stdout>...</local-command-stdout>",
  "context_usage": { "total_tokens": 40000, "raw_max_tokens": 1000000, "percentage": 4, "categories": [...] }
}
```

```json
// result
{
  "type": "result",
  "subtype": "success",
  "local_command": "context",
  "num_turns": 0,
  "total_cost_usd": 0,
  "usage": { "input_tokens": 0, "output_tokens": 0, ... }
}
```

Observed `local_command` values in our probes: `mcp`, `effort`, `config`. Documented/observed previously: `context`, `usage`. Not every local command sets `local_command`; the TUI refusals did not.

#### Which commands emit what

| Command | Local events | Structured field | Result | Notes |
|---|---|---|---|---|
| `/context` | synthetic `assistant` + `local_command_run` + `local_command_source` | `context_usage` | `local_command:"context"` | Appends a report (~2–3k tokens); not read-only. |
| `/usage`, `/cost` | synthetic `assistant` + `local_command_run` + `local_command_source` | `usage_report` | `local_command:"usage"` | Plan windows, extra usage. |
| `/mcp` | synthetic `assistant` + `local_command_run` + `local_command_source` | none | `local_command:"mcp"` | Text summary only; no server array. |
| `/effort status` | local command | none | `local_command:"effort"` | One line: “Effort level: …”. |
| `/config` | local command | none | `local_command:"config"` | No-arg prints key list; `key=value` applies. |
| `/model <arg>` | local text | none | text | No structured model list; app header may be stale. |
| `/fast`, `/output-style`, `/rename`, `/color` | local text | none | text | Local/session settings. |
| `/help`, `/status`, `/permissions`, `/vim` | none | none | text “isn't available in this environment” | TUI-only refusal; $0, no `local_command`. |
| Prompt/skill (`/init`, `/review`, `/compact`, plugin skills) | normal assistant/tool stream | none | normal result | Usage/cost; not a local command. |

The reliable marker is `result.local_command` (plus `local_command_run` on the synthetic assistant). A TUI refusal has neither; a prompt has normal usage and no `local_command`.

### 2.3 Timing: `init` is turn-triggered; `initialize` is available at spawn

In our app-shaped probe (stdin open, no user frame), **no `system/init` event arrived** for 30–180 s. `initialize` responded immediately with the full catalog. `system/init` arrived only after we wrote a user frame (`/help`). This is consistent with the earlier notes that `init` is re-emitted at turn boundaries, but it means:

- Do **not** wait for `init.slash_commands` to build the composer registry.
- Use the `initialize` control response, which is already sent at spawn.
- `init.mcp_servers` is a turn-start snapshot; the first paint of a draft/live session may not have it until the first send.

### 2.4 Command registry: `initialize.commands` vs `init.slash_commands`

| Source | Contents | When | Size | Stable? |
|---|---|---|---|---|
| `initialize` response `commands` | `{name, description, argumentHint, aliases?, builtin?}` for 139 entries, 55 builtin | At spawn, before any turn | ~66 KB in this account | Per session; reflects plugins/skills/cwd. Best registry. |
| `init.slash_commands` | 139 **names only** | At each turn start | ~3 KB | Same underlying set; skill names may be namespaced (`anthropic-skills:foo` vs `foo`); no metadata |
| `init.terminal_slash_commands` | Subset of names whose UX is terminal-bound (`doctor`, `color`, `focus`, `reload-plugins` here) | At turn start | Tiny | Subset only; does **not** include every TUI-only command. |
| `--disable-slash-commands` | Disables all skills/commands | At launch | — | Not a solution; app would have to own everything. |

Variability observed:

- Baseline fixture (real account/plugins): 40 MCP servers, **139** `slash_commands`, 55 builtin.
- `mode-manual-nosettings.jsonl` (no plugins): **55** `slash_commands`, 4 terminal.
- Empty temp `CLAUDE_CONFIG_DIR`: **48** `slash_commands`, 4 terminal.
- `permission-deny.jsonl`: 140 `slash_commands` (one extra plugin command).
- The counts in this report are sample figures of the size a full installation gives. The committed
  fixture files hold a shortened, made-up list of commands and servers, so counting them gives fewer.

The command set is **not** stable across versions/accounts/plugins/cwd. Examples of drift in 2.1.327: `/agents` is described as “(removed)”; `/pr_comments` was removed in 2.1.91; `/todos` is gone (replaced by `/tasks`); `/review` is an alias of `/code-review`; `/cost` is an alias of `/usage`; `/settings` is an alias of `/config`.

`initialize.commands` gives aliases, so the app must resolve them (`/review` → `code-review`, `/cost` → `usage`, `/reset`/`/new` → `clear`, `/settings` → `config`, `/checkup` → `doctor`). It does not give a command “kind” (local vs prompt vs TUI); that remains app-side classification. `builtin:true` covers both local builtins and prompt builtins (`/init`, `/compact`, `/code-review`), so `builtin` alone is not enough.

### 2.5 Command matrix

Legend:

- **Kind:** APP = app-native control; LOCAL = CLI local, $0; PROMPT = model turn/cost; TUI = terminal-only; AUTH = account/auth UI; SESSION = changes conversation/session.
- **Registry:** `builtin` / `alias` / `skill` / `absent` (not in `initialize.commands`; may still be refused by the CLI or fall through) / `removed`.
- **Today:** what Skein does now, and what the user sees.
- **Decision:** what to build. “Native” means intercept and do not send the text.

| Command | Kind | Registry 2.1.327 | Today in Skein | Why | Decision |
|---|---|---|---|---|---|
| `/help` | APP/TUI | absent | `claude -p "/help"` → "`/help` isn't available in this environment." ($0). App shows that text. | Print mode has no TUI help; command is terminal-only/refused. | **Native help overlay** from `initialize.commands`; block send. |
| `/clear` | APP/SESSION | builtin | CLI clears context; no transcript echo. App transcript keeps old messages, so view and model context diverge. | Local session command; app has no matching reset. | **Native new session/reset**; only when idle. |
| `/compact` | LOCAL/PROMPT | builtin | CLI summarizes (model call), app shows normal events; no compaction marker; cost. | Compaction calls the model and shrinks context. | **Confirm + pass through**, render a compaction divider and update context. |
| `/context` | APP | builtin | CLI emits `context_usage` + markdown; app shows markdown, ignores the object; report appends ~2–3k tokens. | App ignores `context_usage`; `/context` is not read-only. | **Native card** via `get_context_usage`; do not send. |
| `/cost` | APP | alias of `usage` | CLI returns usage text; app shows markdown; `usage_report` ignored. | Alias of `/usage`; local structured. | **Native usage popover** via `get_usage`; block text. |
| `/usage` | APP | builtin | Same as `/cost`; `usage_report` ignored. | Local structured command; no native card. | **Native usage popover**; no transcript row. |
| `/model` | APP | builtin | With arg: CLI changes model, prints text; app header may stay stale until next `init`. No arg: picker not available in `-p`; text/error. | Print mode has no picker; app state not refreshed. | **Native picker** via `set_model` + `get_settings`; no transcript row. |
| `/effort` | APP | builtin | With level: CLI changes effort; typed command bypasses the native rail and does not refresh the header. No arg/status: text. | App already has `apply_flag_settings`. | **Intercept**; map args to `apply_flag_settings`; show applied value. |
| `/fast` | APP/LOCAL | builtin | `on or off` local toggle (limited in `-p`); app shows text; no state UI. | `fast_mode_state` is in init/initialize; no native toggle. | **Native chip/toggle** in phase 1 pass-through; refresh state. |
| `/extra-usage` | APP/AUTH | builtin, "Renamed to /usage-credits" | Local alias/notice; app shows text. | Account/credits UI is not in print mode. | **Native usage/credits popover**; block text. |
| `/rate-limit-options` | APP/AUTH | absent | Not tested; likely TUI refusal or model fallback. | TUI wait/upgrade menu; no print mode. | **Native usage popover** (reset time, external link); block. |
| `/mcp` | APP | builtin | No arg: text summary only ("40 MCP servers... Use /mcp in the terminal"); `local_command:"mcp"`, no structured array. Args: `reconnect/enable/disable` act. | Print mode has no menu; app ignores `init.mcp_servers`. | **Native MCP manager** via `mcp_status`; block summary text. |
| `/permissions` | APP/TUI | absent | "`/permissions` isn't available in this environment." ($0). | TUI dialog; no print mode. | **Native permissions panel** (read-only first); block send. |
| `/config` | APP/LOCAL | builtin | No arg: prints usage/key list; `local_command:"config"`. `key=value`: sets a setting, text. | No settings UI in print mode; app has a Settings modal for some keys. | **Native settings** for known keys; pass through advanced `key=value` with confirmation; never send no-arg. |
| `/agents` | APP | builtin, "(removed)" | Local reminder text; app shows text. | Deprecated; app has a crew view. | **Map to crew view**; block text. |
| `/hooks` | APP/TUI | absent | Not tested; likely TUI refusal/model fallback. | Hook config UI is TUI-only. | **Native read-only hooks list** (future); terminal escape; block. |
| `/plugins` | APP/TUI | absent | Not tested; likely TUI refusal/model fallback. | Plugin manager is TUI-only. | **Native read-only plugin list** from `init.plugins`; terminal for install; block. |
| `/memory` | APP/TUI | absent | Not tested; likely TUI refusal/model fallback. | Edits CLAUDE.md/auto-memory; TUI-only. | **Native memory viewer/editor** (future); terminal; block. |
| `/login` | AUTH/TUI | absent | Not tested; likely TUI refusal/model fallback. | Interactive auth; print mode can't. | **Native account panel** (signed-in state); "Sign in in terminal"; block. |
| `/logout` | AUTH/TUI | absent | Same. | Interactive auth. | Same; confirm. Block. |
| `/resume` | APP/TUI | absent | Not tested; likely TUI picker/refusal; app has a session rail. | Session picker is TUI; app owns sessions. | **Native session rail**; block. |
| `/rewind` | APP/TUI | absent | Not tested; TUI checkpoint picker; file-mutating. | Checkpoints/rewind is TUI and changes files; app has no checkpoints. | **Block** until checkpoint UI; explain. |
| `/export` | APP/FILE | absent | Not tested; likely TUI dialog. | Writes a file/clipboard; no print mode. | **Native export transcript** (Markdown/JSON). |
| `/vim` | TUI | absent | "`/vim` isn't available in this environment." ($0). | Editor mode is TUI-only. | **Block**; app textarea. |
| `/terminal-setup` | TUI | absent | Not tested; likely TUI refusal. | Installs terminal keybindings; irrelevant in app. | **Block**; app handles Shift+Enter. |
| `/add-dir` | APP/TUI | absent | Not tested; likely model fallback (not in commands). | Changes permission scope; TUI path prompt. | **Native working-dir management** (future); block send. |
| `/init` | PROMPT | builtin | Runs a model turn, writes CLAUDE.md; app shows tools/text; costs. | Legitimate prompt command; not local. | **Allow with confirmation**; badge "writes files / costs". |
| `/review` | PROMPT | alias of `code-review` | Runs a review (model/agents); costs. | Prompt command; can be expensive. | **Allow with confirmation**; resolve alias; show agent/cost warning. |
| `/security-review` | PROMPT | builtin | Runs security review; costs. | Prompt command. | **Allow with confirmation**. |
| `/pr_comments` | removed | absent | Likely model fallback (not in commands). | Removed in 2.1.91; no command. | **Block**; tell user to ask Claude directly. |
| `/output-style` | APP/LOCAL | builtin | No arg: lists styles; with style: switches; text. | Print mode supports list/switch; `initialize.available_output_styles` exists. | **Native select** or pass-through with a card. |
| `/statusline` | TUI | absent | Not tested; likely TUI refusal/model fallback. | Status line is TUI-only; app has a topbar. | **Block**; app topbar. |
| `/todos` | removed/unknown | absent | **Fell through to model**: `num_turns:2`, `$0.27`; model said not installed. | Not a command in 2.1.327; app sent as prompt. | **Block**; map to tasks/crew panel. Critical. |
| `/tasks` | APP/TUI | absent | Not tested; likely TUI refusal/model fallback. | Background task manager is TUI; app has task rows. | **Native tasks panel**; block. |
| `/bashes` | APP/TUI | absent | Same as `/tasks`. | Alias of tasks; TUI background shells. | **Native tasks/terminals**; block. |
| `/bug` | APP/SUPPORT | absent | Not tested; likely TUI dialog/model fallback. | Feedback dialog is TUI. | **Native report link/flow**; block. |
| `/release-notes` | APP/INFO | absent | Not tested; likely TUI picker/model fallback. | Changelog picker is TUI. | **External link**; block. |
| `/privacy-settings` | AUTH | absent | Not tested; likely TUI/model fallback. | Account/privacy UI is TUI. | **External link**; block. |
| `/upgrade` | AUTH | absent | Not tested; likely TUI/model fallback. | Opens browser upgrade page; TUI. | **External link**; block. |
| `/install-github-app` | AUTH/TUI | absent | Not tested; likely TUI/model fallback. | GitHub App setup wizard; TUI. | **Terminal escape**; block. |
| `/doctor` | PROMPT | builtin skill | Runs a skill/model turn; costs; may diagnose. | Built-in skill, not local. | **Allow with confirmation**; badge. |
| `/status` | APP | absent | "`/status` isn't available in this environment." ($0). | TUI Settings/Status tab; no print mode. | **Native status panel** from `initialize` (version/model/account/mode/connectivity); block. |

**Also relevant:** `/plan` is not in the 2.1.327 registry; plan mode is a permission-mode/control feature. `/rename`, `/color`, `/advisor`, `/autocompact`, `/reload-plugins`, `/reload-skills`, `/goal`, `/recap`, `/insights`, `/team-onboarding`, `/list-agents`, `/skill-doctor`, `/ultrareview`, `/schedule`, `/loop`, `/batch`, `/simplify`, `/code-review`, `/deep-research`, `/design`, `/dataviz`, `/verify`, `/debug`, `/run`, `/run-skill-generator`, `/claude-api`, `/workflow-authoring`, `/plugin-authoring`, `/fewer-permission-prompts`, `/update-config` are in the registry as builtins or skills. Most are prompt/skill commands and cost money; `/rename`, `/color`, `/advisor`, `/autocompact`, `/reload-plugins`, `/reload-skills` are local.

**Fast-mode caveat:** the baseline fixture reports `fast_mode_state:"off"` with `fast_mode_disabled_reason:"sdk_opt_in_required"`, so `/fast` may refuse or no-op in print mode even though it is in the registry. Treat it as a native status chip first, not a guaranteed toggle.

### 2.6 What already works acceptably

Short list:

- `/effort <level>` — changes the applied effort. The app already has a native rail, but typed commands bypass it and do not refresh the header.
- `/model <alias>` — changes the model; the app header may be stale until the next `init`.
- `/config key=value` — sets a known setting; output is text.
- `/output-style <style>` — switches style; output is text.
- `/rename <name>` — renames the CLI session; the app's session title may not update.
- `/context`, `/usage`, `/cost` — produce useful text, but no structured card and `/context` mutates the transcript.
- `/compact`, `/init`, `/review`, `/security-review`, `/doctor` — work as intended prompt commands, but cost money and need confirmation/badges.
- `/mcp` — works only as a text summary; not acceptable for management.

Everything else is either native UI to build, terminal-only to block, or a prompt command to gate.

### 2.7 Which commands do not work with the prompt/stream-json approach

**Terminal UI / interactive pickers:** `/help`, `/status`, `/permissions`, `/config` (no arg), `/vim`, `/terminal-setup`, `/hooks`, `/plugins`, `/memory`, `/login`, `/logout`, `/resume`, `/rewind`, `/export`, `/statusline`, `/tasks`, `/bashes`, `/bug`, `/release-notes`, `/privacy-settings`, `/upgrade`, `/install-github-app`, `/add-dir`, `/todos`.

**Pickers that need an argument in `-p`:** `/model` (no arg), `/mcp` (no arg = summary), `/config` (no arg = usage), `/output-style` (no arg = list), `/fast` (no arg may toggle; limited in `-p`), `/effort` (no arg = status/picker).

**File/session side effects that desync the app:** `/clear` (context reset without transcript echo), `/compact` (context shrink without marker), `/resume` (session switch inside the CLI), `/rewind` (conversation/file rollback), `/export` (file/clipboard), `/add-dir` (permission scope), `/init` (writes CLAUDE.md), `/memory` (edits memory).

**Removed/unknown commands:** `/pr_comments` (removed 2.1.91), `/todos` (gone in 2.1.327), `/review` only as an alias, `/agents` deprecated.

---

## 3. Slash command solution design

### 3.1 Registry

**Primary source:** the `initialize` control response.

- Capture the payload in `declarePerTaskStop()` instead of discarding it.
- Store a compact catalog server-side:
  ```ts
  type CommandInfo = {
    name: string
    description: string
    argumentHint: string
    aliases: string[]
    builtin: boolean
    kind: 'app' | 'local' | 'prompt' | 'terminal' | 'unknown'
  }
  ```
- Keep full descriptions server-side; send only name/description/hint/aliases/builtin/kind to the renderer. The full 139-command payload is ~66 KB; do not put it in every state/SSE frame.
- Refresh on `initialize`/`reinitialize` and on any future `commands_changed` event; otherwise cache per `(claude_code_version, cwd, plugin/skill fingerprint)`.
- Fallback for older CLIs: `init.slash_commands` names + a small app-native map; no descriptions until the first turn.

**Classification:** app-side maps, not a CLI field.

- `APP_NATIVE`: `/model`, `/effort`, `/fast`, `/context`, `/usage`, `/cost`, `/mcp`, `/clear`, `/compact`, `/help`, `/status`, `/permissions`, `/config`, `/output-style`, `/agents`, `/resume`, `/export`, `/tasks`, `/bashes`, `/add-dir`, `/login`, `/logout`, `/hooks`, `/plugins`, `/memory`.
- `TERMINAL_ONLY`: `/vim`, `/terminal-setup`, `/rewind`, `/statusline`, `/pr_comments`, `/todos`, `/bug`, `/release-notes`, `/privacy-settings`, `/upgrade`, `/install-github-app`, `/rate-limit-options`.
- `PROMPT_ALWAYS`: non-builtin commands (skills/custom) and builtin prompt commands (`/init`, `/review`, `/code-review`, `/security-review`, `/compact`, `/doctor`, `/batch`, `/simplify`, `/schedule`, `/loop`, `/ultrareview`, …).
- `LOCAL_PASSTHROUGH`: `/config key=value`, `/output-style <style>`, `/rename`, `/color`, `/advisor`, `/autocompact`, `/reload-plugins`, `/reload-skills`.
- If a command is in `terminal_slash_commands`, treat it as terminal-only unless the app has a native handler.
- If a command is in the registry but not in any map, default to **prompt/skill with a visible cost badge**, not silent local. This is safer than assuming local.

### 3.2 Composer `/` autocomplete

- Trigger only when `/` is the first character of the composer and there is no whitespace before it. A `/` mid-sentence is plain text.
- Render a popover above the composer with a fixed max-height and internal scroll. It must not change composer height or push the transcript (AGENTS.md: hover/focus reveals never reflow).
- Filter by subsequence; rank app-native, then local, then prompt/skill; match aliases and show the canonical name.
- Show name, `argumentHint`, a one-line description, and a badge (`app`, `local`, `prompt`, `terminal`, `blocked`).
- Keyboard: Up/Down, Enter/Tab accept, Esc close. Accepting inserts `name ` (and a space) without sending.
- Draft sessions: use the last cached catalog plus app-native commands; mark CLI/skill commands “available after start” if the cache is absent. Do not spawn a process just to populate autocomplete.
- Subagent panes: no composer, so no autocomplete; the shared transcript still renders local-command cards.

### 3.3 Send interceptor

Before `/send`:

1. Parse the first token; require `^/([A-Za-z0-9:_-]+)(?:\s+([\s\S]*))?$`.
2. Resolve aliases against the catalog.
3. If not in the catalog and not a known app-native command → **block**. Inline error: “Unknown command. Did you mean …?” with a secondary **Send as message** action. Never auto-send.
4. If `kind === 'terminal'` → **block**. Inline error + **Open terminal** / **Copy command**. Do not fake TUI.
5. If `kind === 'app'` → call the native handler. Do not write a user frame. For commands that need a confirmation (`/compact`, `/clear`), open a confirmation first.
6. If `kind === 'local'` → either use a native control (preferred for `/context`, `/usage`, `/model`, `/effort`, `/mcp`) or write the text and render a local-command card from `local_command_run`/`local_command`.
7. If `kind === 'prompt'` → write the text as a normal prompt, but show a pre-send badge/confirmation for expensive commands (`/code-review`, `/security-review`, `/init`, `/compact`, `/batch`, `/ultrareview`). Attachments are allowed only for prompt commands.
8. If the session is busy, app-native commands either run immediately (status/read-only) or are disabled (`/clear`, `/compact`); prompt commands follow the existing queue.

**Defense in depth:** add a `command` field to the `/send` body (`{name, kind}`). The server rejects text starting with `/` when `command` is absent or `kind` is not `local`/`prompt`. This prevents a stale client or a script from bypassing the interceptor. If that is too strict for existing integrations, gate it behind a server option and keep the client-side guard.

### 3.4 Structured rendering

Add one shared transcript entry kind, `local-command`, rendered by the same `Transcript` component in main and subagent views (AGENTS.md: one renderer). It should show:

- command name + args, a subtle “local” badge, duration, and $0;
- a one-line result summary;
- an expandable detail area for the structured payload;
- an action button when relevant (`Manage MCP`, `Show context`, `Show usage`).

Per command:

| Command | Renderer |
|---|---|
| `/context` | Context card from `get_context_usage`: used/window/percentage, categories, MCP tools/instructions. Do not append `/context` to the transcript. |
| `/usage`, `/cost` | Usage popover/card from `get_usage`: plan windows, reset times, extra usage. Do not append the markdown report. |
| `/model` | Header model chip updates from `get_settings`; no transcript row. |
| `/effort` | Header effort chip updates from `get_settings`; no transcript row. |
| `/mcp` | Summary card: counts by status, top failing/needs-auth servers, **Manage** button. Do not dump 40 rows into the transcript. |
| `/config` | Key/value diff card; show old → new for the keys changed. |
| `/clear` | New session/draft; no local-command row in the old transcript. |
| `/compact` | Divider “Context compacted” with before/after tokens and cost; update the ring. |
| `/rename` | Session title update. |

Do not use `<synthetic>` as a model reply; filter it from model labels and turn footers.

### 3.5 Terminal escape hatch

For TUI-only commands, offer a real terminal instead of a fake dialog:

- **Open terminal** at the session cwd with `claude --resume <session-id>` (or `claude` for a new session).
- **Copy command** (e.g. `/hooks`) for the user to paste.
- On Windows/Electron: spawn Windows Terminal (`wt.exe -d <cwd> claude --resume <id>`) or PowerShell (`powershell -NoExit -Command "Set-Location ...; claude --resume ..."`) detached. In browser mode, show the command and a copy button; do not pretend to open a terminal.
- Make it clear that the terminal session is a separate UI over the same session; changes (clear/compact/resume) may conflict with the app. Recommend stopping the app session first for destructive commands.

### 3.6 Versioning / capability discovery

- Store `claude_code_version`, `capabilities`, `commands`, `models`, `agents`, `output_style`, `available_output_styles`, `account` from `initialize`.
- Gate features by `commands` presence and capability names, not version strings.
- If `commands` is missing (older CLI), show app-native commands only until the first `init`, then use `slash_commands` names.
- Log a dev warning when the command set differs from the last snapshot after a CLI upgrade; keep a fixture test.
- Do not hardcode the full built-in list. Keep only the small app-native/terminal blocklist and the prompt-cost list.

---

## 4. MCP deep dive

### 4.1 What the user sees today

The reported `/mcp` output:

```text
40 MCP servers: 2 connected, 26 not connected, 12 not configured, 0 disabled. Use /mcp in the terminal for details.
```

This is the CLI's print-mode summary, not the app's data. The 40 are mostly plugin and claude.ai connectors:

- Baseline fixture (`fixtures/baseline-2turns.jsonl`, 2.1.327): **40** rows = **38 plugin** + **2 claude.ai**; statuses `needs-auth:26`, `failed:12`, `pending:2`.
- `mode-manual-nosettings.jsonl` (no plugins): 2 claude.ai connectors.
- The app's own `init` event already contains these rows (`name`, `status`, `source`), but the app ignores them.

The CLI buckets are coarse: “not connected” lumps needs-auth/failed/pending; “not configured” means an empty URL (often a plugin placeholder). A native manager should compute precise counts: connected / needs-auth / failed / pending / disabled / not configured.

### 4.2 Config locations and scopes

| Scope | Stored in | Key | Shared | Loads |
|---|---|---|---|---|
| **local** (default) | `~/.claude.json` (or `$CLAUDE_CONFIG_DIR/.claude.json`) | `projects["<abs cwd>"].mcpServers` | No | Current project only |
| **project** | `<cwd>/.mcp.json` | top-level `mcpServers` | Yes, via git | Current project only |
| **user** | `~/.claude.json` | top-level `mcpServers` | No | All projects |
| **plugin** | plugin manifest | plugin `mcpServers` | Via plugin | Where plugin is enabled |
| **claude.ai** | account | connector | Account | Sessions that load connectors |
| **dynamic** | `--mcp-config` or `mcp_set_servers` | session | No | Current session only |
| **managed** | managed settings / `managed-mcp.json` | `managedMcpServers` | Org policy | Per policy |

Precedence (highest first): **local → project → user → plugin → claude.ai**; managed servers rank above all. Duplicates across the three scopes match by **name**; plugins/connectors match by **endpoint** (URL/command, with scheme/host case, default port, trailing slash normalization). The whole entry from the winning source is used; fields are not merged.

Observed on disk (temp `CLAUDE_CONFIG_DIR`):

```json
// ~/.claude.json — user scope
{ "mcpServers": { "probe-user": { "type": "http", "url": "https://example.invalid/mcp" } } }

// ~/.claude.json — local scope
{
  "projects": {
    "C:/Users/dev/AppData/Local/Temp/slash-command-mcp/probe-cwd": {
      "allowedTools": [],
      "mcpContextUris": [],
      "mcpServers": {
        "probe-local": {
          "type": "stdio",
          "command": "node",
          "args": ["-e", "process.stdin.resume()"],
          "env": { "PROBE_TOKEN": "abc" }
        }
      },
      "enabledMcpjsonServers": [],
      "disabledMcpjsonServers": [],
      "hasTrustDialogAccepted": false
    }
  }
}
```

```json
// <cwd>/.mcp.json — project scope
{ "mcpServers": { "probe-project": { "type": "sse", "url": "https://example.invalid/sse" } } }
```

Important details:

- **Windows project keys use forward slashes** (`C:/Users/...`), even when the cwd was passed with backslashes. Existing `~/.claude.json` files can contain both `C:\\work\\lantern` and `C:/work/lantern` keys (we saw this for another project). Direct config code must normalize and handle duplicates; CLI shell-out avoids the issue.
- **`CLAUDE_CONFIG_DIR` relocates the config root.** Our whole write-path experiment ran in a temp config dir and wrote `$CLAUDE_CONFIG_DIR/.claude.json`; the app must resolve this env var, not hardcode `~`.
- Local scope is **not** `.claude/settings.local.json`; MCP local scope lives in `~/.claude.json`. General local settings are separate.
- Project scope is `.mcp.json` at the session cwd. `--add-dir` directories do not get their `.mcp.json` loaded.
- `~/.claude.json` is large (about 200 KB in the inspected installation) and contains project history, costs, approvals, and trust flags. It is shared with the CLI; direct writes are risky.

### 4.3 Approval, trust, and disabling (three different lists)

| Mechanism | Where | Meaning |
|---|---|---|
| `enabledMcpjsonServers` / `disabledMcpjsonServers` | settings files (user/project/local/managed) | Approve/reject project `.mcp.json` servers. Approval is per project. |
| `enableAllProjectMcpServers` | settings | Approve all project servers (dangerous). |
| `disabledMcpServers` / `enabledMcpServers` | `~/.claude.json` project entry | Per-project runtime toggle. `disabledMcpServers` is the opt-out list for user/plugin/connector/built-in servers; `enabledMcpServers` is the opt-in list for default-off built-ins. They are disjoint; one list is consulted per server. |
| `hasTrustDialogAccepted` | `~/.claude.json` project entry | Workspace trust. Committed approvals in `.claude/settings.json` are ignored until trusted; user/managed/`--settings` approvals still apply. |

**Critical print-mode behavior:** the docs say, “In `claude -p` runs, Agent SDK sessions, and cloud sessions ... Claude Code can't show that prompt: it loads project-scoped servers without asking.” Our probe confirmed this with `hasTrustDialogAccepted:false`: a project-scoped stdio server connected in `-p`. `--strict-mcp-config` skips all config-file servers (including user/local), so it is a blunt instrument; `--setting-sources` excludes project settings but not `.mcp.json`.

**Implication for Skein:** current sessions can auto-run a repo's `.mcp.json` stdio servers. Before building a manager, add a consent/warning path. Do not treat “workspace trusted” as sufficient for `-p`; the CLI approval prompt is skipped.

### 4.4 Transports and configuration

| Transport | Config fields | Add syntax | Auth |
|---|---|---|---|
| **stdio** | `command`, `args[]`, `env{}` | `claude mcp add <name> -- <cmd> [args]`; `-e KEY=value` | Env secrets; server runs as your user |
| **http** (`streamable-http` alias) | `url`, `headers{}`, `headersHelper?`, `timeout?`, `alwaysLoad?`, `oauth?` | `--transport http <url>`; `-H "Header: value"` | OAuth 2.0 or headers; recommended transport |
| **sse** (deprecated) | `url`, `headers{}`, … | `--transport sse <url>` | OAuth/headers; HTTP auto-fallback since 2.1.265 |
| **ws** | `url`, `headers{}`, `headersHelper?`, `timeout?`, `alwaysLoad?` | `claude mcp add-json` only; `--transport` rejects `ws` | Header-only; no OAuth |
| **sdk** | in-process server | SDK only | Host-managed; not allowed in `.mcp.json`/`~/.claude.json` |
| **claude.ai connector** | account connector | claude.ai settings / `claude mcp add --web` | claude.ai session; not editable in Claude Code config |

Other fields:

- `${VAR}` and `${VAR:-default}` expansion in `command`, `args`, `env`, `url`, `headers`. Missing vars warn and load unexpanded; credential-like vars (`ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, cloud tokens, `HTTPS_PROXY`, `NPM_TOKEN`, …) read as empty in remote `url`/`headers` to prevent exfiltration.
- `headersHelper` runs a command to produce headers; trust is required before it runs.
- `timeout` per server (ms); `alwaysLoad`; tool search/deferred loading; `MCP_TIMEOUT`, `MCP_TOOL_TIMEOUT`.
- Reserved names: `workspace`, `claude-in-chrome`, `computer-use`, `Claude Preview`, `Claude Browser`. `claude mcp add` rejects them.
- User-added names: letters, numbers, hyphens, underscores only. Plugin/connector names can contain spaces/colons (`plugin:garden-tools:seedbank`, `claude.ai Seed Bank`) and are not editable.
- Same name in multiple scopes warns; endpoints may differ; OAuth is per endpoint, so sign-in may be needed separately.

#### Tool permissions

MCP tools are named `mcp__<server>__<tool>`. Permission rules can allow or deny a tool or a whole server through `permissions.allow` / `permissions.deny` in settings, or `--allowedTools` / `--disallowedTools`. A server tool can also be marked `always_ask`, forcing approval on every call even when a rule would allow it. The `mcp_status` tool rows expose `readOnly` and `destructive` annotations, which are useful for a tool list and a permission hint. The app should show tool names/annotations and link to the existing permissions surface; editing permission rules is out of scope for #12.

### 4.5 CLI commands

| Command | Output / behavior | Suitable for UI? |
|---|---|---|
| `claude mcp list` | Human text; health-checks every server; 30 s timeout per failing stdio server; shows `✔ Connected`, `! Needs authentication`, `✘ Failed to connect`, `⏸ Pending approval`, `⊘ Disabled for this project`, `✘ Blocked by enterprise managed policy`. No JSON. | **No.** Slow, connects to servers, human text. |
| `claude mcp get <name>` | Human text: scope, status, issue, type, command/args or URL, **Environment:** values, **Headers:** values, OAuth client/callback, timeout. Health-checks. | **No.** Prints secrets; slow. |
| `claude mcp add` | Writes config; `--scope local, project, user`, `--transport stdio, sse, http`, `-e`, `-H`, `--callback-port`, `--client-id`, `--client-secret` (prompt). Prints `Added ... to <scope> config` and `File modified: ...`. | **Yes for add**, with stdin/secret care. |
| `claude mcp add-json` | Writes config from JSON; `-` reads stdin (2.1.327+); `--scope`; `--client-secret`. Prints `Added ...`. | **Yes**, best for complex config/secrets. |
| `claude mcp remove` | Removes from scope; prints `Removed ...`; for remote servers deletes OAuth tokens and client registration. | **Yes for remove**, with confirmation. |
| `claude mcp login` | OAuth flow; `--no-browser` prints URL and waits for redirect paste; needs interactive terminal. | **Not ideal**; use control auth instead. |
| `claude mcp logout` | Clears stored OAuth credentials. | **Yes/alternative**; control `mcp_clear_auth`. |
| `claude mcp reset-project-choices` | Resets approved/rejected `.mcp.json` servers. | Advanced only. |
| `claude mcp serve` | Runs Claude as an MCP server. | Irrelevant. |

There is **no `claude mcp edit`** and **no CLI enable/disable** command. Edit means remove+add (loses OAuth tokens) or a direct config write; toggle means `/mcp` or the control request.

Observed output examples (temp config, fake servers):

```text
Added HTTP MCP server probe-user with URL: https://example.invalid/mcp to user config
File modified: C:\Users\dev\AppData\Local\Temp\slash-command-mcp\cfg\.claude.json

Added stdio MCP server probe-local with command: node -e process.stdin.resume() to local config
File modified: ...\.claude.json [project: C:/Users/dev/.../probe-cwd]

Added SSE MCP server probe-project with URL: https://example.invalid/sse to project config
File modified: ...\probe-cwd\.mcp.json

Removed MCP server probe-local from local config
File modified: ...\.claude.json [project: ...]

MCP server probe-user already exists in user config
Invalid name bad name: x. Names can only contain letters, numbers, hyphens, and underscores.
```

`claude mcp get` secret leakage (fake test values):

```text
probe-local:
  Scope: Local config (private to you in this project)
  Status: ✘ Failed to connect
  Issue: MCP server "probe-local" connection timed out after 30000ms
  Type: stdio
  Command: node
  Args: -e process.stdin.resume()
  Environment:
    PROBE_TOKEN=abc
```

```text
probe-json:
  Scope: User config (available in all your projects)
  Status: ✘ Failed to connect
  Type: http
  URL: https://example.invalid/json
  Headers:
    Authorization: Bearer supersecret
```

Do not surface `claude mcp get` output directly.

### 4.6 Control requests (the good path)

All of these use the app's existing `requestControl()` shape. Tested in an app-shaped `-p --input-format stream-json` session.

| Subtype | Request | Response | Persists? | Tested |
|---|---|---|---|---|
| `initialize` | `{perTaskStopAffordance:true}` | `{commands, agents, models, output_style, available_output_styles, account, capabilities, claude_code_version, fast_mode_state, fast_mode_disabled_reason, ...}` | No | **Yes** (66 KB) |
| `mcp_status` | `{}` | `{mcpServers:[{name,status,error?,config,transport,urlHost?,scope,source,serverInfo?,tools?,toolCount?}]}` | No | **Yes** |
| `mcp_toggle` | `{serverName, enabled}` | `{}` (success) | **Yes** — writes `disabledMcpServers` in the project entry; flush is delayed (~5 s in probe) | **Yes** |
| `mcp_reconnect` | `{serverName}` | `{}` | No | Docs/SDK; not exercised |
| `mcp_authenticate` | `{serverName, redirectUri?, redirectUriOnly?}` | `{authUrl}` (schema/binary; not exercised) | Tokens CLI-owned | Binary only |
| `mcp_oauth_callback_url` | `{serverName, callbackUrl}` | `{}` | Tokens CLI-owned | Binary only |
| `mcp_clear_auth` | `{serverName}` | `{}` | Clears tokens | Binary only |
| `mcp_set_servers` | `{servers:{name:config}}` | `{added:[],removed:[],errors:{}}` | **No** — session-only | **Yes** |
| `mcp_read_resource` | `{serverName, uri}` | resource | No | Capability `mcp_read_resource_v1` |
| `mcp_message` | SDK MCP message | result | No | SDK MCP only |

Observed `mcp_status` rows:

```json
// connected stdio
{
  "name": "probe-stdio",
  "status": "connected",
  "serverInfo": { "name": "probe-stdio", "version": "1.0.0" },
  "config": { "type": "stdio", "command": "node", "args": [".../probe-mcp-server.mjs"] },
  "transport": "stdio",
  "scope": "dynamic",
  "source": "dynamic",
  "tools": [
    { "name": "echo", "annotations": { "readOnly": true } },
    { "name": "write_note", "annotations": { "destructive": true } }
  ]
}
```

```json
// failed HTTP — note the secret in config.headers
{
  "name": "probe-http-secret",
  "status": "failed",
  "error": "ECONNREFUSED: Unable to connect. Is the computer able to access the url?",
  "config": {
    "type": "http",
    "url": "http://127.0.0.1:9/mcp",
    "headers": { "Authorization": "Bearer super-secret-token" }
  },
  "transport": "http",
  "scope": "dynamic",
  "source": "dynamic"
}
```

```json
// project/local scopes
{ "name": "probe-project2", "status": "connected", "scope": "project", "source": "project", ... }
{ "name": "probe-local2", "status": "disabled", "scope": "local", "source": "local", ... }
```

Key facts:

- `mcp_status` returns **HTTP headers in plaintext** (Authorization bearer in our probe). It did **not** return stdio `env` in our probe, but do not rely on that. Redact both defensively before the renderer/logs.
- `tools` includes name + annotations (`readOnly`, `destructive`); descriptions were omitted in our probe (the SDK type marks description optional). The CLI may omit `tools`/`serverInfo`/`capabilities` and send `toolCount` instead when the reply is too large; handle missing fields.
- `scope`/`source` are strings; observed `local`, `project`, `user`, `dynamic`. Plugin/claude.ai rows will report their own source; do not assume only these values.
- `init.mcp_servers` is only `{name,status,source}`; use it for first paint, not details.
- `mcp_status` is fast (~ms) and does not perform a health check/reconnect; it reports current state.
- `mcp_toggle` returns success before the config file is visibly updated. Our immediate check missed `disabledMcpServers`; a 5-second wait showed it. Treat persistence as asynchronous and refresh/poll.
- `mcp_set_servers` does **not** write config. It is useful for “apply without saving” and for ephemeral servers, not for persistent add. It only manages servers it added; settings-file/plugin servers keep running (SDK docs).
- `mcp_authenticate`/`mcp_oauth_callback_url`/`mcp_clear_auth` exist in the CLI control schema but are **not** in the public TypeScript SDK method list. Treat them as internal/undocumented, version-gate them, and test against a local OAuth server before shipping.

**Launch-time vs live.** `mcpServers` passed in the `initialize` request, or via `--mcp-config`, are launch-time configuration; `--await-initialize` is required for launch-time fields in `initialize` (plugins, MCP servers, settings) and requires stdin to be piped. Skein does not use `--await-initialize`. `mcp_set_servers` is the live, session-only path; `mcp_status`, `mcp_toggle`, `mcp_reconnect`, and the auth controls are live and do **not** need `--await-initialize`. Our probe used the app's existing initialize and no `--await-initialize`, and `mcp_status` worked.

### 4.7 Interactive `/mcp` vs print `/mcp`

| Mode | What happens |
|---|---|
| Interactive terminal `/mcp` | Opens a menu: servers grouped by scope/source, status, tool count, `cached` status, per-server actions (Authenticate/Re-authenticate, Reconnect, Disable/Enable, Clear authentication, View tools), OAuth browser flow, “Reconnect all” via `/mcp reconnect all`. Toggling writes `disabledMcpServers` per project. |
| `claude -p "/mcp"` | No menu. No arg prints a **text summary** (`40 MCP servers: ... Use /mcp in the terminal for details.`). Args `reconnect / enable / disable [server / all]` still act. Result has `local_command:"mcp"` and text; **no structured server array**. |
| `claude -p "/mcp reconnect all"` | Retries failed/needs-auth servers; still text. |
| App today | Sends `/mcp` as a prompt; shows the summary text. Cannot list, inspect, authenticate, toggle, or add. |

### 4.8 Status and auth semantics

Status values (SDK type and observations):

- `connected` — server responded; tools available.
- `failed` — connection/discovery failed; `error` has detail. Remote servers may retry in the background.
- `needs-auth` — 401/403 or stored token rejected; requires OAuth.
- `pending` — still connecting/reconnecting; do not treat as failed. Init may report `pending` before the connection settles.
- `disabled` — per-project toggle; no connection, tools removed.
- “not configured” — computed by the UI when a remote config has an empty `url`; not a connection attempt. Plugin placeholders often use this.

Auth:

- HTTP/SSE OAuth 2.0 with dynamic client registration; fixed callback port (`oauth.callbackPort` / `--callback-port`); preconfigured `clientId`/`clientSecret`; `headersHelper`.
- A `401`/`403` flags `needs-auth` unless an `Authorization` header is configured; then it is a failed connection (fix the header).
- `claude -p` has no `/mcp` panel and does not run OAuth; auth must happen in an interactive session, `claude mcp login`, or the control flow above.
- Tokens are stored by the CLI (credential store/keychain); the app must never read/copy them. `mcp_clear_auth`/`claude mcp logout` clears; removing a remote server also deletes tokens and client registration.
- `mcp-needs-auth-cache.json` is a UI hint with timestamps/ids, not authoritative status.
- claude.ai connectors authenticate at claude.ai, not through Claude Code OAuth; link out.

### 4.9 Security findings (must address)

1. **Project `.mcp.json` auto-runs in `-p`.** Confirmed with `hasTrustDialogAccepted:false`. A malicious repo can define a stdio command and it will start when a Skein session starts. This is the highest-risk item.
2. **`mcp_status` leaks HTTP headers.** `config.headers.Authorization` came back in plaintext. Redact server-side before state/SSE/logs.
3. **`claude mcp get` leaks env/headers.** It prints `Environment:` values and `Headers:` values. Never parse it into UI without filtering.
4. **Config files are plaintext.** `env` and `headers` are stored as written. Use `${VAR}` references, warn, mask, and never log.
5. **`claude mcp add -e KEY=value` exposes secrets in the process list.** Prefer `add-json -` with stdin.
6. **Plugin/connector names are untrusted display text** (spaces/colons, account-controlled). Escape them; base trust on `source`, not `name`.
7. **Reserved names** can shadow built-ins; reject them in the add form.
8. **Remove+add loses OAuth tokens** and may require re-auth; warn before “edit”.
9. **`mcp_set_servers` is session-only**; do not present it as “saved”. Show a “not saved” badge and offer restart/persist.
10. **Direct writes race the CLI.** `~/.claude.json` is written by the CLI for project history/costs/toggles; editing it while a session is live can be overwritten. Prefer CLI writes; if direct, stop the session and use atomic replace + backup + lock.

### 4.10 How the app should read MCP state

**Data model:**

```ts
type McpRow = {
  name: string
  status: 'connected' | 'failed' | 'needs-auth' | 'pending' | 'disabled' | 'unknown'
  source: 'local' | 'project' | 'user' | 'plugin' | 'claudeai' | 'dynamic' | 'managed' | string
  scope?: string
  transport?: 'stdio' | 'http' | 'sse' | 'ws' | 'sdk' | string
  summary: string            // command or urlHost, never a secret
  toolCount?: number
  tools?: { name: string; annotations?: { readOnly?: boolean; destructive?: boolean; openWorld?: boolean } }[]
  serverInfo?: { name: string; version: string }
  error?: string             // redacted
  editable: boolean          // local/project/user only
  canToggle: boolean
  canAuthenticate: boolean
  hasSecrets: boolean
  configured: boolean        // false when a remote url is empty
}
```

**Read path:**

1. On `init` or `initialize`, seed rows from `init.mcp_servers` (name/status/source). This is instant and needs no extra call.
2. When the MCP panel opens, call `mcp_status` (10 s timeout). Merge by name/source; live rows win. Add `toolCount` from `tools.length`. If a row is missing from `mcp_status`, keep the init row and mark its status “unknown” rather than dropping it.
3. Parse config files **only** to fill `editable`, scope, and definitions that are not in live rows (e.g., no live session, disabled/missing). Do not use config as the source of live status.
4. On no live session, show config-only rows marked “not checked” with the last-known status from the transcript, if any. Do not spawn a process just to list.
5. `mcp_server_errors` from `init` for skipped `--mcp-config` entries; show a warning row.
6. Do **not** call `claude mcp list/get` for the panel.

**Counts:** connected, needs-auth, failed, pending, disabled, not configured (empty URL), total. Group by source (This project / Project / User / Plugins / claude.ai / Managed). Only local/project/user are editable; plugins/connectors are read-only with a link.

### 4.11 How the app should write MCP state

**Phase 1 (read-only) — no writes.** List, inspect, authenticate/toggle maybe later.

**Phase 2 (actions that don't add/remove config):**

- Enable/disable: `mcp_toggle {serverName, enabled}`. Update after response; refresh `mcp_status`; persistence may lag. Show “disabled for this project”.
- Reconnect: `mcp_reconnect {serverName}`. Refresh status; show spinner.
- Authenticate: `mcp_authenticate {serverName}` → open `authUrl` externally → paste callback → `mcp_oauth_callback_url {serverName, callbackUrl}` → refresh. If the CLI owns the callback, show “waiting for browser” and poll. If unsupported, fall back to `claude mcp login --no-browser` in a terminal.
- Clear auth: `mcp_clear_auth {serverName}` with confirmation; refresh.
- Ephemeral add: `mcp_set_servers` with a “not saved” badge; do not write config.

**Phase 3 (persistent add/remove):**

- Add: `claude mcp add-json - --scope <scope>` with JSON on stdin. Validate name, reserved names, transport, URL/command; warn about secrets; optionally test in a temp session. For simple stdio/HTTP, `claude mcp add` is fine, but `-e`/`-H` expose values in process args; prefer stdin JSON for secrets.
- Remove: `claude mcp remove <name> -s <scope>`; confirm; warn OAuth tokens/client registration are deleted for remote servers; project scope modifies `.mcp.json` (shared/committed) — show the file and require explicit confirmation.
- Edit: no CLI edit. Recommended: **defer**. Options:
  - remove+add (simple; loses OAuth; re-auth);
  - direct atomic config write (precise; high risk; stop session, backup, validate, preserve unknown keys);
  - `mcp_set_servers` changed config (live, but session-only; not persisted).
  For phase 3, support “Duplicate & edit as new name” and “Edit JSON (advanced)” with a diff, backup, and idle-only guard. Do not silently rewrite config.
- Apply: config changes require a process restart. After a write, show a banner “Restart session to apply”; stop only when idle (`requesting:false`, queue empty); resume the same session id; refresh `initialize`/`mcp_status`. `mcp_toggle`/auth/reconnect apply live.
- Concurrency: a per-config mutex in the server; only one write at a time; re-read and verify; backup `~/.claude.json`/`.mcp.json` before write; write temp in the same directory + rename; never write if JSON parse fails; detect mtime changes and retry once. For phase 1/2, use CLI writes only, which own the file.
- Secrets: redact `headers`/`env` in all API responses; send `headerKeys`/`envKeys` and `hasSecret`; mask values in forms; reveal only on explicit per-field action; never log; never put tokens in URLs; prefer `${VAR}`.

**Project consent:** before spawning a session in a cwd with `.mcp.json`, scan it read-only and show a consent sheet:

- list server names, transport, command/url (redact args that look like secrets);
- “Run project servers” (default off) / “Start without project servers” / “Cancel”;
- store an app-side approval keyed by project path + hash of `.mcp.json`; re-prompt on change;
- “Start without” can use `--strict-mcp-config` (all config-file servers off) for phase 1; a later phase can merge approved user/local/project servers into a temp `--mcp-config` and keep `--strict-mcp-config` for precision. Be explicit that this changes plugin/connector availability.
- Never auto-approve because the repo is git-trusted; `-p` skips the CLI prompt anyway.

### 4.12 Options comparison

| Option | Read/list | Add/remove | Edit | Auth | Toggle | Risks | Verdict |
|---|---|---|---|---|---|---|---|
| **A. Direct config read/write** | Fast, offline, full definitions; must parse 3+ sources, precedence, plugin/connector omissions; easy to leak secrets | Full control; must replicate schema/validation/scope/approval; races with CLI; large shared file | Full control; high risk | Must implement OAuth? No — tokens CLI-owned; can write `oauth` config | Write `disabledMcpServers` | Corruption, lost updates, path normalization, duplicate project keys, secrets | **Read-only helper**, not first write path |
| **B. Shell out to `claude mcp`** | `list/get` slow, human text, health-checks, secrets; no JSON | Robust schema/scope/locks; output parseable; `add-json -` for secrets | **No edit command**; remove+add loses OAuth | `login` interactive; `--no-browser` paste; not structured | No CLI toggle | Process interaction; output drift; 30 s timeouts; secret output | **Best persistence for add/remove**; not list/auth |
| **C. SDK/control requests** | `mcp_status` structured, fast, tools/status/scope/source; headers leak | `mcp_set_servers` session-only; no persistence | Session-only changed config | `mcp_authenticate`/callback (undocumented but present) | `mcp_toggle` persists | Live-only; internal protocol; version drift; headers redaction | **Best status/toggle/auth/reconnect** |
| **D. Hybrid** | `init` + `mcp_status` + config read for editable metadata | `claude mcp add-json/remove` when idle | Defer/direct advanced | Control auth; terminal fallback | Control toggle | Same as above, but bounded | **Recommended** |

**Recommendation:** **D. Hybrid**, with a strict read-only first slice:

- Read: `init.mcp_servers` + `mcp_status` + config read for `editable`.
- Act: `mcp_toggle`, `mcp_reconnect`, `mcp_authenticate`/callback, `mcp_clear_auth`.
- Persist: `claude mcp add-json -` / `remove` only when idle; restart/resume to apply.
- Never: `claude mcp list/get` in the UI; direct writes while live; auto-run project servers.

---

## 5. Phased plan

### Phase 0 — Catalog capture (server-side, no UI, no cost)

**Goal:** make the CLI catalog available to the app without spawning anything new.

- Extend `LiveSession.declarePerTaskStop()` to retain the `initialize` response payload.
- Store compact `commands`, `models`, `agents`, `output_style`, `available_output_styles`, `account`, `capabilities`, `claude_code_version`, `fast_mode_state`, `fast_mode_disabled_reason`.
- Add `GET /api/sessions/:id/catalog` (or a state field that is not re-sent on every event).
- Capture `init.mcp_servers` / `mcp_server_errors` in state.
- Add `classifyCommand(name)` with app-native/terminal/prompt/local maps.
- Tests: fixture-based, no model turns; assert 139/55 counts against a stored 2.1.327 fixture; assert aliases (`/review`, `/cost`, `/settings`, `/reset`).
- Acceptance: composer can list app-native + CLI commands before the first send; no cost; no transcript change.

### Phase 1 — Composer `/` autocomplete + interceptor

**Goal:** stop accidental model turns; make the common commands native.

- Popover overlay (no reflow) with filter, keyboard nav, badges, argument hints.
- Interceptor with the four outcomes; block unknown/terminal; explicit “Send as message” only.
- Native handlers for `/help`, `/status`, `/model`, `/effort`, `/context`, `/usage`, `/cost`, `/mcp` (summary card + Manage), `/clear`, `/compact` (confirm), `/config` (known keys), `/output-style`, `/permissions` (read-only), `/agents` (crew), `/tasks`/`/bashes` (tasks), `/export` (download), `/resume` (rail).
- Local-command transcript card; synthesize from `local_command_run`/`local_command`; one renderer.
- Server guard: reject raw `/...` sends without a resolved `command` intent (optional flag for compatibility).
- Acceptance: `/todos` cannot spend; `/help` opens native help; `/mcp` opens panel; `/context` uses `get_context_usage`; `/model` uses `set_model`; `/usage` uses `get_usage`; no unknown command reaches `/send`.

### Phase 2 — MCP read-only manager

**Goal:** replace the `/mcp` text summary with a real list.

- `GET /api/sessions/:id/mcp` returns redacted rows + counts + `fetchedAt` + `source` (`init`/`live`/`config`).
- UI: grouped list (This project / Project / User / Plugins / claude.ai / Managed), status dots, transport, tool count, auth/disabled badges; detail drawer with redacted config, tools/annotations, serverInfo, error.
- Refresh on open and after turns; no background polling.
- Project `.mcp.json` consent sheet before spawn; “start without project servers” option.
- “Open terminal” escape hatch for plugin/hook/auth actions not yet native.
- Acceptance: 40-row list < 1 s from init; details < 2 s from `mcp_status`; no secrets in renderer/API/logs; no server starts just to list.

### Phase 3 — MCP actions

**Goal:** make the common management actions work without the terminal.

- Toggle: `mcp_toggle`; optimistic “saving…” then refresh; persistence lag handled.
- Reconnect: `mcp_reconnect`.
- Auth: `mcp_authenticate` → external browser → callback paste → `mcp_oauth_callback_url`; fallback terminal `claude mcp login --no-browser`.
- Clear auth: `mcp_clear_auth` + confirm.
- Ephemeral add: `mcp_set_servers` with “not saved” badge (optional).
- Error mapping: policy blocked, needs-auth, failed with issue, pending, disabled.
- Acceptance: disable persists after flush; auth completes against a local test OAuth server; no token handling in app; all errors actionable.

### Phase 4 — Persistent add/remove/edit + apply

**Goal:** full manager, safely.

- Add: `claude mcp add-json - --scope` with validation, secret-safe stdin, optional test; project scope shows `.mcp.json` diff.
- Remove: `claude mcp remove -s`; OAuth token deletion warning; project file diff.
- Edit: defer; “Duplicate & edit as new name” and “Edit JSON (advanced)” with backup/atomic write/idle guard/diff; no silent rewrite.
- Apply/restart: banner; stop only idle; resume same id; refresh catalog/MCP; show new rows.
- Concurrency: per-config mutex; backup; temp+rename; parse validation; mtime retry.
- Acceptance: add/remove local/user/project in a temp config; restart preserves transcript; malformed config refuses safely; no secrets in logs.

### Phase 5 — Polish and unify

- Move the MCP manager into Settings or the right sidebar; share with a future provider adapter.
- Show per-server context cost from `get_context_usage` (`mcpTools`, `mcpInstructions`); suggest disabling unused servers.
- Cache command catalog per CLI version/cwd/plugin fingerprint; refresh on upgrade.
- Add tests for command drift and MCP status shapes; document the control requests as internal/version-gated.
- Optional: `mcp_set_servers` “Apply without restart” with a clear “not saved” state.

---

## 6. Top recommendation (one paragraph)

**Build the command registry from the `initialize` control response the app already receives, and put a hard interceptor in front of `/send`.** Classify every command as app-native, CLI-local pass-through, prompt/skill (with cost confirmation), or terminal-only/unknown (block + terminal escape). Then make `/mcp` native using `init.mcp_servers` for first paint and `mcp_status` for details, with `mcp_toggle`/`mcp_reconnect`/`mcp_authenticate` for actions. Persist add/remove with `claude mcp add-json -`/`remove` only when the session is idle, restart/resume to apply, and never use `claude mcp list/get` in the UI. Add a project `.mcp.json` consent sheet before any of this ships, because `-p` currently auto-runs project servers.

---

## 7. Open questions and risks

1. **`mcp_authenticate` over raw stream-json** — present in the CLI control schema, but not in the public TypeScript SDK method list and not exercised. Test with a local OAuth MCP server before shipping; otherwise fall back to `claude mcp login --no-browser` in a terminal.
2. **`mcp_toggle` flush timing** — config write was visible after ~5 s, not immediately. Decide whether to poll `disabledMcpServers` or trust local state + next `mcp_status`.
3. **`mcp_status` secret fields** — HTTP headers leaked in 2.1.327; stdio env did not. Redact all `headers`/`env` regardless of version.
4. **`mcp_status` truncation** — large replies may omit `tools`/`serverInfo`/`capabilities` and send `toolCount`. Handle missing fields.
5. **`initialize.commands` availability** — older CLIs may not return it. Fallback to `init.slash_commands` after the first turn; app-native commands before that.
6. **Draft-session registry** — no live process; cache the last catalog per `(version, cwd, plugin fingerprint)` or show only app-native commands. Do not spawn a process just for autocomplete.
7. **TUI-only detection** — `terminal_slash_commands` is incomplete; some TUI commands are absent from the registry and may be refused (`/help`, `/status`, `/permissions`, `/vim`) or fall through (`/todos`). Keep an app-side blocklist and prefer blocking.
8. **Project MCP consent** — `-p` bypasses CLI approval; `--strict-mcp-config` is all-or-nothing. Decide between “no MCP” and a merged temp `--mcp-config` of approved servers; the latter must preserve precedence and plugin/connector behavior.
9. **Direct config edit** — remove+add loses OAuth; direct write risks corruption/races. Defer edit or make it an advanced, idle-only, backed-up JSON editor.
10. **Windows terminal escape hatch** — Windows Terminal/PowerShell detection, cwd quoting, resume id; browser mode can only copy the command.
11. **Cost UX for prompt commands** — `/code-review`, `/security-review`, `/init`, `/compact`, `/batch`, `/ultrareview` can cost real money; confirm with an estimate or at least a clear badge. The accidental `/todos` spend shows how easy it is to cross the line.
12. **Command catalog size** — 66 KB; don't broadcast it in every state frame. Cache server-side and send compact metadata.

---

## 8. Sources

### Official documentation (accessed 2 December 2026)

| Source | Used for |
|---|---|
| https://code.claude.com/docs/en/mcp | Scopes, config locations, precedence, transports, approval/trust, disable lists, OAuth, `claude mcp` commands, status, `-p` auto-load, secrets/`${VAR}` |
| https://code.claude.com/docs/en/commands | Command descriptions and `-p` availability (`/model`, `/effort`, `/mcp`, `/config`, `/output-style`, `/fast`, `/clear`, `/compact`, `/resume`, `/rewind`, `/export`, `/permissions`, `/status`, `/help`, `/vim`, `/terminal-setup`, `/tasks`, `/pr_comments`, `/doctor`, etc.) |
| https://code.claude.com/docs/en/headless | `system/init` fields, `mcp_servers`/`mcp_server_errors`, print-mode command notes (`/model`, `/effort`, `/fast`, `/color`, `/rename`, `/mcp`, `/config`, `/output-style`, terminal-only commands) |
| https://code.claude.com/docs/en/agent-sdk/mcp | `mcpServerStatus()`, status values, connection timing, OAuth in `-p`, error handling |
| https://code.claude.com/docs/en/agent-sdk/typescript | `McpServerStatus`, `McpSetServersResult`, `setMcpServers()`, `toggleMcpServer()`, `reconnectMcpServer()`, `supportedCommands()`, `SlashCommand` |
| https://code.claude.com/docs/en/settings | Settings files, approval keys, `--setting-sources` context |
| https://platform.claude.com/docs/en/agent-sdk/mcp | Agent SDK MCP page (mirror/redirect of the above) |

### CLI observation (2.1.327, Windows)

| Observation | Result |
|---|---|
| `claude --version` | `2.1.327 (Claude Code)` |
| `claude --help` | `-p`, stream-json, `--mcp-config`, `--strict-mcp-config`, `--permission-mode`, `--effort`, `--model`, `--resume`, `--session-id`, `--disable-slash-commands`, `--setting-sources`, `--safe-mode`, `--restricted`; no `--await-initialize` in public help |
| `claude mcp --help` | `add`, `add-json`, `add-from-claude-desktop`, `get`, `list`, `login`, `logout`, `remove`, `reset-project-choices`, `serve`; no edit/toggle |
| `claude mcp add --help` | `--scope local, user, project` (default local), `--transport stdio, sse, http`, `-e/--env`, `-H/--header`, `--callback-port`, `--client-id`, `--client-secret` |
| `claude mcp list/get` | Human text; health-checks; 30 s stdio timeout; env/header values printed; no JSON |
| `claude mcp add/remove/add-json` in temp `CLAUDE_CONFIG_DIR` | Wrote/removed local/user/project config; output formats above; name validation; duplicate error |
| `initialize` control response | 139 commands / 55 builtin / 14 models / 66 KB; includes descriptions, argument hints, aliases, `supportedEffortLevels`, `account`, `capabilities` |
| `mcp_status` control | Structured rows; connected/failed/disabled; config/transport/scope/source/tools; HTTP headers leaked; stdio env omitted |
| `mcp_toggle` control | `{}` success; `disabledMcpServers` persisted after ~5 s; init then shows `disabled` |
| `mcp_set_servers` control | `{added,removed,errors}`; config unchanged; session-only |
| `mcp_authenticate`/`mcp_oauth_callback_url`/`mcp_clear_auth` | Present in CLI control schema/binary strings; not exercised |

### App code

| File | Relevance |
|---|---|
| `app/src/components/Composer.tsx` | Plain text send; no slash detection |
| `app/src/components/SessionView.tsx` | `onSend` wires composer to `send()` |
| `app/server/sessions-http.mjs` | `POST /send` accepts text/attachments only |
| `app/server/session-registry.mjs` | `send()` attaches/spawns then `live.send()` |
| `app/server/live-session.mjs` | Spawn args, user frame, `requestControl`, `initialize`, `get_settings`, `apply_flag_settings`, `stop_task`; initialize payload discarded |
| `app/src/model.ts` | No `<synthetic>`/`local_command`/`context_usage`/`usage_report` handling |
| `app/src/types.ts` | `ResultEvent.local_command` typed but unused |
| `app/server/models-catalog.mjs` | Per-alias `/model` probes; could use `initialize.models` |
| `fixtures/baseline-2turns.jsonl` | `init` with `mcp_servers` and `slash_commands` (the recorded run: 40 MCP servers, 139 slash commands) |
| `fixtures/mode-manual-nosettings.jsonl` | `init` without plugins (the recorded run: 55 slash commands, 2 claude.ai connectors) |
| `TODO.md` §12 | The #12 entry (not edited) |

### Probe artifacts (temp, not committed)

All under `C:\Users\dev\AppData\Local\Temp\slash-command-mcp\`:

- `mcp-status-init.jsonl` / `.init.json` — initialize + mcp_status probe.
- `mcp-status-scopes.jsonl` — local/project/user scopes.
- `mcp-status-headers.jsonl` — HTTP header leak.
- `mcp-toggle.jsonl` / `mcp-toggle2.jsonl` — toggle + delayed persistence.
- `mcp-set-servers.jsonl` — session-only add.
- `probe-cwd\slash-probe-results.json` — local command results (`/mcp`, `/effort status`).
- `cfg\.claude.json`, `probe-cwd\.mcp.json` — temp config write-path experiment.
- `probe-mcp-server.mjs`, `probe-mcp.json`, `probe-http-headers.json` — benign test MCP servers/configs.
- `docs-*.md` — downloaded official docs used for citations.

---

## Appendix A — exact probe commands

```powershell
# Version/help
claude --version
claude --help
claude mcp --help
claude mcp add --help
claude mcp list --help
claude mcp get --help
claude mcp add-json --help
claude mcp login --help
claude mcp remove --help
claude auth --help

# Read-only MCP status (health checks; no config writes)
claude mcp list
claude mcp get "claude.ai Seed Bank"
claude mcp get "plugin:garden-tools:seedbank"

# Local command probes ($0)
claude -p "/help" --output-format json --strict-mcp-config --mcp-config '{"mcpServers":{}}'
claude -p "/status" ...
claude -p "/permissions" ...
claude -p "/config" ...
claude -p "/vim" ...
claude -p "/mcp" ...
claude -p "/effort status" ...

# The one paid probe (do not repeat)
claude -p "/todos" --output-format json --strict-mcp-config --mcp-config '{"mcpServers":{}}'
# -> num_turns 2, total_cost_usd 0.27

# Initialize + mcp_status control probe (no user prompt; $0)
node probe-control-init.mjs <cwd> <out.jsonl>
# sends: initialize {perTaskStopAffordance:true}; then mcp_status
# init arrives after a local /help frame; initialize arrives at spawn

# Toggle probe (temp config only)
$env:CLAUDE_CONFIG_DIR = "$env:TEMP\slash-command-mcp\cfg"
node probe-generic.mjs <cwd> <out.jsonl> '@toggle-request.json'

# Session-only set servers probe (temp config only)
node probe-generic.mjs <cwd> <out.jsonl> '@set-servers-request.json'

# Temp config write-path experiment
$env:CLAUDE_CONFIG_DIR = "$env:TEMP\slash-command-mcp\cfg"
claude mcp add --scope user probe-user --transport http https://example.invalid/mcp
claude mcp add --scope local probe-local --env PROBE_TOKEN=abc -- node -e "process.stdin.resume()"
claude mcp add --scope project probe-project --transport sse https://example.invalid/sse
claude mcp add-json --scope user probe-json -   # JSON on stdin
claude mcp remove probe-local -s local
claude mcp remove probe-project -s project
```

No real `~/.claude.json`, real `.mcp.json`, or real MCP server definitions were modified. All writes used a temp `CLAUDE_CONFIG_DIR` and temp cwd. Read-only `claude mcp list/get` may refresh CLI caches such as `mcp-needs-auth-cache.json`, but it does not change server definitions. The repo report is uncommitted.

---

## Appendix B — command counts and aliases observed

```text
Real config (baseline fixture):
  mcp_servers: 40  (plugin 38, claudeai 2)
  statuses: needs-auth 26, failed 12, pending 2
  slash_commands: 139
  terminal_slash_commands: 4  (doctor, color, focus, reload-plugins)

Clean config (mode-manual-nosettings):
  mcp_servers: 2 (claudeai)
  slash_commands: 55
  terminal_slash_commands: 4

Empty temp config:
  slash_commands: 48
  terminal_slash_commands: 4

initialize.commands in real config:
  total 139, builtin 55, non-builtin 84 (plugin/skill commands)

Aliases observed:
  code-review -> review
  usage -> cost, stats
  clear -> reset, new
  config -> settings
  doctor -> checkup
```

**Command classifications used in this report** are app-side judgments from the docs + registry, not a CLI-provided field. `builtin:true` does not distinguish local from prompt; `terminal_slash_commands` is incomplete. That is why the app needs a small explicit map and a conservative default (prompt with cost badge).
