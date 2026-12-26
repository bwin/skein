<!-- report: {"title":"First-party tools for Claude: MCP, scope and permissions","blurb":"How Skein can give only its own sessions additional tools: the existing MCP launch plumbing, in-process HTTP vs stdio servers, config merging, session tokens, the headless permission gap, candidate read-only tools and a minimal first slice. Research only.","tags":["mcp","tools","permissions","claude-code","app-tools","research","new"]} -->
# First-party tools for Claude: MCP, scope and permissions

Date: 2026-12-06

Status: **research / recommendation only**. No first-party tool is shipped.

## Short version

Yes: MCP can give extra tools to only the sessions the app spawns. The launch
plumbing already exists: `resolveMcpLaunchPlan()` can turn a project
`.mcp.json` into `--strict-mcp-config --mcp-config <private temp file>`, and
`LiveSession.start()` appends the resulting `mcpArgs` to the CLI command.

Three things are missing before a tool is usable:

1. **A server.** The app has no first-party MCP endpoint and no
   `@modelcontextprotocol/sdk` dependency.
2. **A safe merge.** Injecting a server must not silently change which user,
   local or project MCP servers load; the three `.mcp.json` cases need three
   explicit merges.
3. **A permission path.** Under `--permission-mode acceptEdits`, an MCP tool
   call is **denied** unless it is pre-allowed (measured below).

**Recommendation:** if a concrete read-only capability is worth adding, start
with an **in-process HTTP MCP server** on the existing loopback app server, one
tool (`mcp__skein__search_sessions`), a per-session token, and an exact
`--allowedTools` allowance for that tool only. Show "Skein tools" in Settings or
the consent sheet; never write them into config; ship no write/control tools
until there is a permission surface. If no concrete tool is needed, do not build
it.

## What exists today

| Piece | Current behaviour | Consequence |
|---|---|---|
| `app/server/mcp-consent.mjs` | Reads `<cwd>/.mcp.json` read-only, sanitizes, hashes, writes approved definitions to a `0600` temp config (Windows ACL scopes it). Supports `stdio`, `http`, `sse`, `ws`; masks secrets. | The same private-config path can carry an app server. |
| `resolveMcpLaunchPlan(cwd, consent)` | No file/empty → `args: []`; no consent → `428`; selected → `--strict-mcp-config --mcp-config <temp>`; zero → `--strict-mcp-config`. | These are the three merge cases; always adding strict would hide user/local servers in case 1. |
| `app/server/live-session.mjs` | Accepts `mcpArgs`, appends to spawn args; strips `ANTHROPIC_*`, Bedrock and Vertex variables (`STRIPPED_ENV`). | Launch injection is centralized; the token/config must not be logged. |
| `app/server/session-registry.mjs` | Resolves the plan in `create()` and `attach()`, stores `mcpCleanup`, calls it on exit. | A first-party config must return cleanup even without a project file. |
| `standalone.mjs`, `sessions-plugin.mjs` | An in-process HTTP server runs in Electron (`port: 0`), `npm run serve` and Vite; the standalone server binds `127.0.0.1` with no authentication beyond a same-origin guard. | The cheapest host for `/mcp`; its lack of auth is why the endpoint needs a token. |
| `app/package.json` | No MCP SDK. | Adding it is a choice, not existing plumbing. |

No first-party server, tool registry or permission prompt exists today.
`app/src/model.ts` parses `permission_denials` from the final `result` and marks
the row "Denied by policy" (`model.ts:1230`); that is post-hoc, not approval.
Without `.mcp.json`, the plan contributes no MCP flags, so ordinary sessions
still load user, local, plugin and connector servers. Preserve that.

### CLI extension points (2.1.327)

Verified with `claude --version` and `claude --help` on 2026-12-06:

| Flag | Fact | Relevance |
|---|---|---|
| `--mcp-config <configs...>` | Files or JSON strings, space-separated. | The injection point; a string avoids a file for an app-only server. |
| `--strict-mcp-config` | Only servers from `--mcp-config`. | Preserves selected-project semantics; wrong for case 1. |
| `--tools <tools...>` | **Built-in** tools only. | Cannot add app tools. |
| `--allowedTools`, `--disallowedTools` | Allow/deny lists; patterns such as `Bash(git *)`. | Simplest launch-time allowlist without a UI or `bypassPermissions`. |
| `--plugin-dir`, `--plugin-url` | Session-only plugin load; repeatable. | MCP plus skills/commands; more packaging surface. |
| `--permission-prompts host or none`, `--permission-prompt-tool` | `none` denies anything that would prompt; `host` is default but the app has no handler. The prompt-tool flag is accepted but **not listed as a standalone option** in 2.1.327. | Future route, not first slice. |

`mcp_set_servers` is a live, session-only control (tested earlier): it adds
servers without writing config, but tool-availability timing is less obvious
than launch config.

## Architecture options

| Option | Cost | Packaging / access | Verdict |
|---|---|---|---|
| **In-process HTTP/SSE** | No extra process | Pure JS; Vite, serve and Electron; direct `SessionRegistry` access | **Recommended** |
| Stdio child per session | ~30–50 MB RSS per session | Needs a Node binary in packaged Electron; app access still needs IPC or a token | Prototype only |
| Plugin directory | Same as its server | Manifest/versioning; session-only; can add skills/commands | Only if those are wanted |
| Agent SDK tools | Replaces the CLI child | Large migration; revalidate controls and events | Not now |

### Recommended shape

```
claude -p --mcp-config <private temp config>
        -> http://127.0.0.1:<actual-port>/mcp
             -> first-party handler -> SessionRegistry / SessionIndex
```

- Add `app/server/first-party-mcp.mjs`; mount `/mcp` in `standalone.mjs` and
  `sessions-plugin.mjs`, outside `/api/` so existing same-origin assumptions do
  not apply by accident.
- Use the SDK's `McpServer` and `StreamableHTTPServerTransport` in stateless mode
  (`sessionIdGenerator: undefined`, `enableJsonResponse: true`). A hand-rolled
  server can answer `initialize`, but the CLI probe sent `server/discover`
  (protocol `2026-07-28`) before falling back; protocol drift is real.
- Resolve the token before the transport and bind handlers to that one session.
  Use the actual bound host and port (OS-assigned in Electron, Vite's in dev).
- The SDK costs about 4.5 MB unpacked and pulls `express`, `hono`, `cors`,
  `jose`, `ajv` and others. Pin it; treat upgrades as protocol changes.

## Config merging and session scoping

| Project `.mcp.json` | Today | With the app server | Why |
|---|---|---|---|
| Missing, or empty | `args: []` | `--mcp-config <app>` | No strict flag: user, local, plugin and connector servers still load. |
| Selected servers | `--strict-mcp-config --mcp-config <temp>` | Same, with `skein` merged into the temp file | Reviewed project servers plus the app server only. |
| Zero selected | `--strict-mcp-config` | `--strict-mcp-config --mcp-config <app>` | Only the app server; the one intentional change from "no MCP". |

```json
{
  "mcpServers": {
    "skein": {
      "type": "http",
      "url": "http://127.0.0.1:54321/mcp",
      "headers": { "Authorization": "Bearer <session-token>" }
    }
  }
}
```

- **Reserve `skein`.** If the project file defines it, fail with
  `mcp_name_conflict`; do not overwrite or rename. In case 1 a user/local server
  with that name can also collide and cannot be checked before launch; use a
  distinctive name or verify `init.mcp_servers` after spawn.
- **Never write into `.mcp.json`, `~/.claude.json` or settings.** A terminal
  `claude` or `claude --resume` outside the app does not get the server.
- **Keep cleanup on every path.** Case 1 currently returns a no-op; the merged
  plan must create a temp file, return cleanup, and have it stored before
  `live.start()` can fail.
- **Separate tool revision from project hash.** A `toolsRevision` makes a tool
  change visible when `.mcp.json` did not change.

## Permissions and visibility

### The headless gap, measured

Two probes against 2.1.327 (Haiku, temporary stdio MCP server, no app code
changed):

| Probe | Flags | Result |
|---|---|---|
| 1 | `-p --permission-mode acceptEdits --strict-mcp-config --mcp-config <probe>` | The model tried `mcp__probe__echo`; `permission_denials` named it; the model saw the denial; `is_error: false`. |
| 2 | Probe 1 plus `--allowedTools mcp__probe__echo` | No denials; the tool ran and returned `ECHO: hello`. |

Probe spend: **$0.02**. **`acceptEdits` does not mean "allow MCP tools"**, and
a denied call is not a failed turn. An unallowed tool is visible but unusable;
the user sees a denied row after the fact.

1. **Pre-allow exact read-only tools.** Pass
   `--allowedTools mcp__skein__search_sessions`; enumerate names rather than
   relying on a wildcard. Enough for the first slice.
2. **Build a permission surface before write tools.** `--permission-prompt-tool`
   can route asks to an MCP tool, but its contract is not in the help text, it is
   version-sensitive, and the app has no approval UI.
3. **Fail closed.** If neither is true, do not inject a tool that requires
   approval; an unusable tool wastes a turn.

### Consent and visibility

The sheet only appears when the project has `.mcp.json` servers, so an injected
server would otherwise be silent. Add a **"Skein tools"** section to
`SettingsModal` (and the consent sheet when open), separate from project servers:
server `skein`, tool list, "read-only", "this project only", "no network",
"token expires with the session"; a toggle for the next launch; a first-run
notice; and no token, credentials or temp path. Do not block every new project
with a sheet for a read-only, project-scoped set; a write tool needs per-call
approval, not a one-time toggle. The first-run notice is the consent for
same-project reads; cross-project reads would need a per-call ask.

Tools appear as `mcp__skein__search_sessions`. Keep names stable, set
`readOnlyHint: true` and `openWorldHint: false`, show the annotations, and label
`mcp__skein__*` as "Skein" in the shared `ToolRow`. Do not fork the renderer. A
connection failure should read "Skein tool unavailable", not "Denied by policy".
Tool descriptions are the model-facing contract; a system prompt is optional.
The companion `reports/system-prompt.md` argues for no app prompt yet; keep each
description self-sufficient.

## Candidate tools

Each schema is part of every request; budget fewer than five tools and ~1 KB
each.

| Tool | Input / output | Scope, caps, privacy | Verdict |
|---|---|---|---|
| `search_sessions(query, limit?)` | Query; up to 5 `{id, title, updatedAt, excerpt}` | **Exact cwd**; 5 results; title ≤120 chars; excerpt ≤500 chars; title/first-prompt only | **Ship first** |
| `read_session(id, from?, maxEvents?)` | Known id; header plus text | Same cwd; ≤200 events; ≤8 KB; no tool payloads | Second step |
| `list_running_tasks()` | Live tasks: session, title, status | Same cwd; ≤50; no prompts/args | Later; needs a tracker |
| `notify(title, body)` | `{delivered}` | 80/200 chars; 1 per 10 s; user strings only | Later if needed |
| `show_artifact(path or HTML)` | Preview acknowledgement | Current project | **Omit**: no preview surface |
| `set_title`, `queue_prompt`, `stop_task` | Title, prompt, task id → `{ok}` | Current session; permission first | Later |

`search_sessions` v1 is not full-text: `SessionIndex` reads metadata (title, cwd,
timestamps, cost), so titles/first prompts are cheap. A JSONL full-text index is
a separate project; if title search is insufficient, add `read_session` with a
range, not a transcript dump.

Scope must be **exact cwd**, not `isCurrent()`: that helper uses
`isWithin(defaultCwd, cwd)` and can include nested folders under the app root.
Compare paths case-insensitively on Windows; reject ids outside the session cwd.

Write/control tools wait. `stop_task` exists as a control request, but a
prompt-injected transcript could stop work. `queue_prompt` could make the model
prompt itself; it needs a loop guard. `set_title` needs a title store. Build the
permission surface first.

## Security and lifecycle

- **Token.** Random 32 bytes per live session; store only its SHA-256 hash,
  mapped to session id, cwd and tool revision. Put the raw token in the `0600`
  temp config, never in logs. Revoke on exit, `dispose()` and resume; session A's
  token must not read session B.
- **Not in the child env.** The CLI launches project stdio servers; they can
  inherit the environment. A `0600` config is narrower, but neither is a boundary
  against malicious same-user code. Treat the token as session scoping and
  defence-in-depth, not a sandbox.
- **Transport.** Bind `127.0.0.1` only (no LAN); reject browser `Origin` and any
  `Sec-Fetch-Site` other than `none` (the CLI sends neither), then require the
  bearer token. No CORS.
- **Prompt injection.** Label excerpts as untrusted data, omit tool results by
  default, and never let a result rewrite the system prompt. Read-only scope
  limits damage; it does not eliminate it.
- **Caps.** Cap bytes/rows per call, total per turn (~16 KB) and calls per token
  (~30/min). Return "stop and summarize" when hit.
- **Failure.** Endpoint down or token revoked → MCP tool error; the CLI turn
  continues and shows a failed row. Time out handlers (~5 s), abort on request
  close, never throw out of the HTTP handler. Resume gets a fresh config.
- **Logging.** Tool name, duration, result bytes, hashed session id. No raw query
  text, transcript contents or `Authorization` header. Redact headers if
  `mcp_status` is surfaced; they are plaintext.
- **Electron vs dev.** HTTP avoids the packaged-Node problem; mount one handler
  in both servers and verify host/port. A stdio child needs
  `ELECTRON_RUN_AS_NODE=1` or a bundled Node plus memory.

## Minimal first slice

If session recall is worth it:

1. Add the SDK, `first-party-mcp.mjs`, `/mcp` in both servers, and a token map.
2. Extend `resolveMcpLaunchPlan()` with the three merges and the `skein`
   conflict check; keep `mcpCleanup` on every path.
3. Add `search_sessions` only: exact cwd, metadata/first-prompt search, 5
   results, 500-char excerpts. Pre-allow exactly `mcp__skein__search_sessions`.
4. Add the Settings row and first-run notice; write no config file.
5. Unit-test the launch plans, token auth, scoping and caps, plus one Haiku
   end-to-end run.

Acceptance tests:

1. An app session sees `skein` in `mcp_status` and calls the tool with no
   `permission_denials`.
2. A terminal `claude` in the same cwd has no `skein`; a `claude --resume`
   outside the app also has none.
3. Selected project servers load plus `skein`; unselected project, user and
   local servers stay absent under strict.
4. Zero selected loads only `skein`; no `.mcp.json` keeps normal servers.
5. A project server named `skein` produces a conflict, not an overwrite.
6. After the CLI session exits, the old token gets `401`; another session's
   token cannot read this session's data.
7. No result comes from another cwd; results and excerpts are capped.
8. Killing the endpoint mid-turn yields a tool error and a completed turn.
9. Packaged Electron and dev both reach the bound port; a browser `Origin` is
   rejected.
10. No user config file is modified; no token in logs or the sheet; the toggle
    removes the tool from the next launch; schema adds less than ~1 KB.

Non-goals: `read_session`, write/control tools, cross-project search, plugins,
stdio, and a per-call permission UI.

## Open questions

- Is session recall a concrete need, or infrastructure looking for a use? If
  not, do not build it.
- Is title/first-prompt search enough, or does the first tool need bounded
  excerpts? That decides whether `read_session` ships together.
- Default-on for read-only tools, or opt-in? Default-on with a first-run notice
  is less friction; opt-in is more conservative.
- Package the SDK, or implement the narrow Streamable HTTP subset?
- Is `--permission-prompt-tool` stable enough for an approval sheet, or should
  writes wait for a permission API?
- Should first-party tools reach subagents in the same session? If not, can the
  CLI's permissions distinguish them?

## Sources

- `app/server/mcp-consent.mjs` — `SERVER_TYPES`, inspection, launch plan, temp
  config.
- `app/server/live-session.mjs` — `STRIPPED_ENV`, `start({ mcpArgs })`.
- `app/server/session-registry.mjs` — create/attach plans, `mcpCleanup`.
- `standalone.mjs`, `sessions-plugin.mjs`, `electron/main.mjs`, `local-guard.mjs`
  — loopback server, Vite mount, same-origin guard.
- `session-index.mjs`, `session-loader.mjs` — metadata index, `isCurrent()`,
  `loadSession()`, `MAX_IMPORTED_EVENTS`.
- `app/src/model.ts` — `permission_denials`, "Denied by policy";
  `McpConsent.tsx`, `SettingsModal.tsx` — current surfaces.
- `app/package.json` — no MCP SDK.
- CLI 2.1.327 — `--help` and the two probes, 2026-12-06 (Haiku, $0.02).
- `@modelcontextprotocol/sdk` 1.32.2 — `npm view` data, 2026-12-06.
- `reports/slash-commands-and-mcp-discovery.md` — scopes, `mcp_status`,
  `mcp_set_servers`, secrets, reserved names.
- Claude Code MCP docs: <https://code.claude.com/docs/en/mcp>; CLI reference:
  <https://code.claude.com/docs/en/cli-reference>; MCP:
  <https://modelcontextprotocol.io/specification>.
