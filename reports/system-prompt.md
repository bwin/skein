<!-- report: {"title":"App system prompt: should Skein inject one?","blurb":"What Claude Code already provides, the --append-system-prompt and snapshot behavior, where an app prompt helps, where it conflicts, and a minimal recommendation. Research only; no production change.","tags":["system-prompt","claude-code","prompting","app-context","research","new"]} -->
# App system prompt: should Skein inject one?

Date: 2026-12-06

Status: **research / recommendation only**. No app prompt is shipped. This report
records what the CLI already does, what an app prompt could add, the snapshot
trap, and a minimal path if the app ever needs one.

## Short version

Skein **can** pass a system prompt: Claude Code 2.1.327 supports
`--append-system-prompt`. Skein **does not**: `app/server/live-session.mjs` passes
neither prompt flag.

**Recommendation: ship no app-level system prompt yet.** The default prompt,
`CLAUDE.md`, settings, skills, plugins and MCP tool descriptions already do the
work. There is no first-party tool surface that needs cross-tool guidance and no
demonstrated formatting failure. A prompt is hidden behavior with per-request
cost, snapshot lag, and no effect on subagents by default.

Two claims in the default prompt are untrue in Skein: output is shown "in a
terminal", and `file_path:line_number` references are clickable. Skein renders
replies in a graphical transcript, and `app/src/markdown.ts` adds no file
linkifier.
These are the first candidates for a two-sentence append, but not yet a
demonstrated defect; fix the UI where possible.

If added later: short, static, versioned, app-owned; `--append-system-prompt`,
never `--system-prompt`; snapshot `on`; no free-form editor in the first slice;
test new, resumed and compacted sessions; do not assume subagents inherit it.

## What exists today

`app/server/live-session.mjs` `start()` builds the arguments at lines 239-260:

```text
-p --input-format stream-json --output-format stream-json --verbose
--include-partial-messages --forward-subagent-text --permission-mode <mode>
[--resume <id> | --session-id <id>] [--model <name>] [--effort <level>]
[--mcp-config ...]
```

There is no prompt flag. `SessionRegistry` creates and resumes with the same
shape (`app/server/session-registry.mjs` lines 281-288 and 372-386), so both
paths are prompt-free. It passes no `--settings`/`--setting-sources`; CLI
discovery applies. `STRIPPED_ENV` (lines 31-38) strips `ANTHROPIC_MODEL`,
`CLAUDE_CODE_USE_BEDROCK` and `CLAUDE_CODE_USE_VERTEX`; no prompt env is set.
MCP args come from `mcp-consent.mjs`: approved server definitions, not app
instructions.

A local 2.1.327 `prompt_snapshot` has **13 blocks, about 10,500 chars, ~2.6k tokens**.
It covers harness, guidance, memory, environment, context, effort and WebSearch.
It already says GFM, dedicated tools, permissions and faithful reporting; text is
version-dependent.

Two mismatches: the prompt says text is "displayed to the user as
Github-flavored markdown in a terminal" and that `file_path:line_number` is
clickable. Skein renders GFM through `marked` and DOMPurify (`app/src/markdown.ts`
lines 1-8), but it is not a terminal and does not turn plain file references
into links. `file_path` appears in tool-row metadata (`app/src/format.ts` lines
13-20, `app/src/components/Transcript.tsx` line 1043), not as an inline link.

The repo has no root `CLAUDE.md`; `.claude/` only has worktrees. The CLI still
loads user/project settings; Skein manages neither. Project conventions belong
in `CLAUDE.md`, not an app prompt. The app is a client, not a different agent.

## The two flags and the snapshot rule

| Flag | Effect | Fit |
|---|---|---|
| `--system-prompt <prompt>` | Replaces the entire default prompt | **Rejected.** Drops tool guidance, safety rules and conventions. |
| `--append-system-prompt <prompt>` | Adds text to the end of the default prompt | **The candidate.** Preserves the CLI prompt. |
| `--system-prompt-file` / `--append-system-prompt-file` | File variants | Optional; hidden from local `--help`; docs and the binary list it. Verify first. |
| `--system-prompt-snapshot <on/off>` | Record once per conversation, or re-render every request | `on` for releases; `off` only for iteration. |

Inline text is in **argv**, visible in process listings; no secrets, tokens or
personal paths. Keep it short; a file variant avoids argv but adds file
management.

**Snapshot is on by default** for this app's launch (the help excludes bare
mode; Skein is not bare). The prompt is rendered on the conversation's first
request, including appended text, recorded, and reused verbatim on every later
request and on `--resume`, even if a later launch passes different text or none.
A change takes effect **when the conversation is compacted** or a new one starts.
`off` re-renders every request, so changes apply immediately but are less stable
and less cache-friendly.

The prompt is **launch-time only**: the app's control requests are `initialize`,
`stop_task`, `get_settings`, `apply_flag_settings` and `interrupt`; none changes
it. Updating the app does not update a live session; the routes are a new
process, a resume, or compaction.

Consequences: new sessions get the prompt; existing sessions keep the recorded
prompt and ignore a new append until compaction; compaction refreshes it, so a
long conversation can change behavior mid-flight even with `on`.

Cost: the append is sent on every request, subject to caching. The default
prompt is ~2.6k tokens; a 1,000-token append is ~40% again, or 200k input tokens
over 200 turns. A 50-150 token prompt costs far less. Measure:
`assistant.message.usage` has `input_tokens`, `cache_creation_input_tokens` and
`cache_read_input_tokens`; dynamic sections may keep the append out of the
static cache prefix.

## What an app prompt could and could not add

| Could add | Must not do |
|---|---|
| App identity: "you are running inside Skein, a desktop client." | Replace the default prompt or duplicate its tool/safety rules. |
| A stable view fact: the user reads a graphical Markdown transcript, not a terminal. | Carry dynamic cwd, git, time, model or per-turn state; snapshot freezes it. |
| A formatting rule the renderer implements, e.g. fenced code with language tags. | Promise UI that does not exist, such as clickable file references. |
| Cross-tool policy once first-party MCP tools exist. | Become a second `CLAUDE.md` or a project-instruction dumping ground. |
| A versioned, testable app-context string. | Contain secrets or pretend to be a security boundary. |

The strongest future case is **first-party tool guidance**. Skein's MCP
arguments are user-approved server definitions, not an app-owned tool surface.
When Skein ships its own tools, put usage rules in their descriptions first; they
travel with the tool and appear at point of use. A system prompt is for policy that
spans tools. Generic formatting is the weakest case: the default prompt already
says GFM.

**Subagents do not inherit it by default.** The documentation says a subagent
receives **its own system prompt plus basic environment details**, "not the
Claude Code system prompt." `--append-subagent-system-prompt` (non-interactive
only) appends to every subagent's prompt, nested included, apart from a forked
subagent, which reuses the conversation's own prompt. Do not rely on
inheritance; verify before shipping a subagent-facing rule.

Prefer the surface: a prompt that describes the UI is a second UI contract and
will drift. If file references should be clickable, implement linkification
instead of telling the model they are not.

## Options

| Option | What it buys | Cost / risk | Verdict |
|---|---|---|---|
| **No app prompt** (current) | Exact CLI behavior; no hidden layer; no prompt cost; no snapshot surprises. | The terminal/clickable claims remain inaccurate. | **Default now.** |
| **One fixed app prompt** | Predictable app context; versionable; testable. | Hidden behavior; per-request tokens; old sessions lag; can conflict with the default prompt. | Only with a concrete defect. |
| **User-editable prompt** | User control; unusual workflows. | Support matrix, prompt injection, secrets in argv, UI work, snapshot confusion. | Not in the first slice. |
| **Per-project prompt** | Project-specific app context. | Duplicates `CLAUDE.md`/settings; fragments behavior; precedence work. | Reject; use `CLAUDE.md`. |
| **Replace the default** | Total control. | Drops safety, tool guidance and conventions; the app owns an entire prompt. | Rejected. |

A fixed prompt is hidden magic unless disclosed. If one ships, a read-only line
in About/Settings is enough; a free-form editor is a product surface, not a
checkbox.

## Recommendation and rollout

**Do not add an app prompt in this slice.** Revisit when a repeatable
user-visible failure comes from the default prompt's UI assumptions, when
first-party MCP tools need cross-tool policy that descriptions cannot carry, or
when the app needs a stable identity statement for support or compliance.

Add only if **all** are yes: the behavior is reproducible and user-visible; it
cannot be fixed in the UI, a tool description or `CLAUDE.md`; the instruction is
stable across projects, turns and model versions; it is short (target under 200
tokens) and app-owned; it tolerates snapshot lag, compaction refresh and
subagent non-inheritance.

### Illustrative prompt (not committed)

```text
You are running inside Skein, a desktop client for Claude Code.
The user reads your replies in a graphical transcript that renders GitHub-flavored
Markdown and fenced code, not a terminal.
Do not describe terminal-only UI as if the user can see it; put commands in
copyable fenced blocks.
```

About 50 tokens. It corrects the stable "terminal" claim only. It deliberately
does not mention clickable file references, because that is better fixed in the
transcript or left alone; encoding it would make the prompt stale the day
linkification ships.

### If it ships

- Put the text in a versioned app-owned constant (e.g. `APP_SYSTEM_PROMPT_V1`)
  in `app/server`, not user data or a settings file.
- Pass it via `--append-system-prompt` in `LiveSession.start()`, after the
  existing flags. Never use `--system-prompt`.
- Pass `--system-prompt-snapshot on` explicitly in release builds; use `off` only
  in development while iterating.
- Keep the string static and secret-free: no cwd, git status, timestamps, user
  names, API keys or per-turn data.
- Do not add `--append-subagent-system-prompt` in the same slice; treat subagent
  guidance as a separate change.
- Disclose a fixed prompt read-only in About/Settings if it materially changes
  behavior. No free-form editor initially.

New sessions get V1 immediately. A resumed pre-V1 session keeps its recorded
prompt until compaction; tell users to start a new session if they need the fix
now. A live session does not change when the app updates. After compaction, a
session launched with V1 gets V1; one still running from the old launch does not.
Rollback is the same: new sessions revert, old ones keep the text until
compaction.

## Test plan

Use a unique marker, then inspect the session's `prompt_snapshot` attachment or
`api-request-shape.shape.system` entry. `notes/MODEL-CONTEXT-NOTES.md` lines 203-208
record both. Do not ship the marker.

| Case | Check | Expected with snapshot `on` |
|---|---|---|
| New session | Send one turn; inspect system blocks | Marker present. |
| Resumed pre-change | Resume a session that sent a turn before V1 | No marker until compaction. |
| Resumed post-change | Resume a V1 session with V2 text | V1 remains until compaction. |
| After compaction | Resume with V2, then compact | V2 present. |
| `off` (dev only) | Resume with `off` and V2 | V2 applies immediately. |
| Tokens/cache | Compare `assistant.message.usage` input/cache fields | Append counted; no surprise invalidation. |
| Subagent | Spawn a Task/Agent subagent; inspect its request shape or log | No marker by default; forked subagent is the exception. |
| Argv | Inspect the process command line and length | No secrets; under the Windows limit. |

No UI changes here, so no storybook/mock update is required. If a read-only
disclosure ships later, update both.

## Open questions

- Are the "terminal" and "clickable" claims causing real failures? Collect
  transcript examples before spending prompt budget.
- Should clickable `file_path:line_number` references be a transcript feature
  instead of a prompt correction? The UI fix is more durable.
- When first-party MCP tools arrive, can their descriptions carry the guidance,
  or is a cross-tool policy needed?
- Is a read-only disclosure enough for trust, or will users expect an editor once
  the app has a prompt at all?

## Sources

- `app/server/live-session.mjs` lines 31-38 (env), 239-260 (args), 413-532
  (control requests).
- `app/server/session-registry.mjs` lines 281-288 and 372-386 (create/resume).
- `app/src/markdown.ts` lines 1-8; `app/src/format.ts` lines 13-20 and
  `app/src/components/Transcript.tsx` line 1043 (file paths as tool metadata).
- `notes/MODEL-CONTEXT-NOTES.md` lines 203-208 (`prompt_snapshot`,
  `api-request-shape.shape.system`).
- `claude --version` and `claude --help`, Claude Code 2.1.327.0, 2026-12-06.
- Claude Code CLI reference: <https://code.claude.com/docs/en/cli-reference>;
  subagents: <https://code.claude.com/docs/en/sub-agents>.
- Local 2.1.327 `prompt_snapshot` observation (13 blocks, about 10,500 characters);
  point-in-time, version-dependent.

Suggested README bullet:

```markdown
- `system-prompt.md` - whether to inject an app-level prompt: append vs replace, snapshot behavior, current gaps and a minimal recommendation.
```
