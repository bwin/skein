<!-- report: {"title":"Claude Code skills — loading, usage and customization","blurb":"How Claude Code SKILL.md skills load, how a Skill call and a slash invocation appear on the wire and in Skein, what the Skills context row costs, and what the app can and cannot present without owning the loader.","tags":["skills","Claude Code","context","discovery","SKILL.md"]} -->
# Claude Code skills — loading, usage and customization

**Date:** 7 December 2026  
**CLI:** `claude` 2.1.327 (`Claude Code 2.1.327.0`), Windows  
**Scope:** This report is about **Claude Code `SKILL.md` skills** — personal, project, plugin, bundled and claude.ai-synced skills, the `Skill` tool and `/skill-name` invocation. It is **not** about the OpenCode agent skills available in this session. The app under study spawns `claude` and reads `~/.claude/projects/**/*.jsonl`; there is no OpenCode-skill implementation in `app/src`, `app/server` or `app/electron` (`rg -i skill` returns 0 matches).  
**Spend:** **$0.003** — one Haiku turn, described in [Paid test](#5-paid-test). All other evidence is existing sessions and files; no other model calls were made.  
**Changes:** discovery only. This report and `reports/skill-loading/` are the only additions; no app, mock, storybook, brand, skill or project files were changed.

---

## Bottom line

1. **Loading is CLI-owned.** The CLI discovers skills, builds the listing, applies the listing budget, decides which descriptions survive, loads the body, and decides whether a skill is user-invocable. Skein does not parse, list, resolve, load or invoke skills.
2. **Usage presentation is app-owned and can be meaningfully improved.** A model-invoked skill arrives as an ordinary `Skill` tool call. The app renders it as a generic `TOOL / Skill / {json} / OK` row; there is no skill name treatment, no “loaded” state, no context row, no picker and no skill history.
3. **A slash invocation is a different path.** `/skill-name` expands to a user message containing `<command-message>` / `<command-name>` / `<command-args>` plus a hidden meta user message with the skill body. It does **not** create a `Skill` tool call. The app shows the three command lines as ordinary user text, gives the session the title “Untitled session”, and shows no skill marker.
4. **The skill listing is already 9,600 tokens in a real session — 24.0% of the 40,000-token used context and essentially the whole 1% listing budget on a 1M window.** The app’s context popover shows only `used / window`; it has no `Skills` category.
5. **The body is disk-only in replay.** The CLI writes the rendered `SKILL.md` as an `isMeta: true` user entry. `session-loader.mjs` drops it. The live stream we captured did not carry it either. The app cannot show the body from the normal event path.
6. **Verdict:** **yes to usage presentation, no to owning loading.** The app can add a first-class skill row/card, a slash-skill chip, a `Skills` context row, a composer picker, a minimap tone and a read-only skill library. It cannot change what loads, what the listing says, the listing budget, the injected body, or exact per-skill cost.

---

## 1. Loading

### 1.1 Where skills live on disk

Observed locations in this environment:

| Scope | Path pattern | Observed here |
|---|---|---|
| Personal | `~/.claude/skills/<skill>/SKILL.md` | `C:\Users\dev\.claude\skills\` exists, but contains only `synced\` and `.trash\`; no user-authored personal skill folders |
| claude.ai synced | `~/.claude/skills/synced/<org>_<user>/<skill>/SKILL.md` | 11 skill directories on disk at inspection; the 30 Nov `/context` counted 12 synced entries (including `leaf-press`, now in `.trash`), e.g. `docs`, `pdf`, `xlsx`, `skill-creator`; `...\synced\f0e1d2c3-...-000000000008\docs\SKILL.md` |
| Project | `<cwd>/.claude/skills/<skill>/SKILL.md` | `C:\work\skein\.claude\skills\` does **not** exist. This repo defines no project skills. |
| Plugin | `<plugin>/skills/<skill>/SKILL.md` | `...\.claude\plugins\synced\<org>_<user>\garden-tools\skills\graft\SKILL.md`; marketplace copy under `...\.claude\plugins\marketplaces\claude-plugins-official\plugins\...` |
| Plugin manifest | `<plugin>/.claude-plugin/plugin.json` | `garden-tools/.claude-plugin/plugin.json` → `{"name":"garden-tools","version":"1.0.0",...}`; the plugin name is the namespace |
| Bundled | CLI-managed temp directory | `claude-api` was recorded at `C:\Users\dev\AppData\Local\Temp\claude\bundled-skills\2.1.309\<hash>\claude-api` (the temp copy was gone by inspection time; the session still records the path) |
| Enterprise / managed | `.claude/skills/<skill>/SKILL.md` in the managed settings dir | Documented; not present in this account |
| Additional directory | `.claude/skills/<skill>/SKILL.md` under `--add-dir` | Documented; the app does not pass `--add-dir` |
| Legacy commands | `.claude/commands/<name>.md` | `~/.claude/commands\` exists; commands are merged into skills by current Claude Code |

The official locations and precedence are documented at <https://code.claude.com/docs/en/skills#choose-where-skills-load>. Plugin skills are namespaced `plugin-name:skill-name`; synced skills use the reserved `anthropic-skills:` namespace.

### 1.2 Frontmatter fields that matter

Across 80 `SKILL.md` files under `~/.claude/skills`, `~/.claude/plugins` and bundled skills (including `.trash` and duplicate plugin copies), the observed keys were: `name` and `description` (80 each), `argument-hint` (24), `license` (12), `version` (10), `user-invocable` (8), `allowed-tools` (7), `compatibility` (6), `disallowed-tools` (3), `tools` (3), `disable-model-invocation` (2), `hooks` (2). The fields that affect loading, invocation or the listing are:

| Field | Effect | Observed example |
|---|---|---|
| `name` | Command name in the `/` menu; defaults to the directory name. Plugin skills still get `plugin:` prefix. | `docs/SKILL.md` → `name: docs`; `initialize.commands` has `docs` with alias `anthropic-skills:docs` |
| `description` | The trigger text put in the listing. This is the main automatic-invocation signal. | `pdf/SKILL.md` has a long “use this skill whenever…” description |
| `when_to_use` | Appended to `description` in the listing; counts toward the 1,536-character cap. | Documented |
| `argument-hint` | Hint shown in the `/` menu; does not change loading. | `garden-tools/skills/prune/SKILL.md`: `argument-hint: "[optional: which row, or how old the trees are]"` |
| `allowed-tools` | Tools the skill may use without asking once invoked; a temporary grant. | `seed-catalog/skills/label/SKILL.md`: `allowed-tools: [Read, Write, Bash(ls *), Bash(mkdir *)]` |
| `disallowed-tools` | Removes tools while the skill is active. | `orchard-care/skills/frost-watch/SKILL.md` |
| `user-invocable` | `false` hides the skill from the `/` menu and blocks `/name`. | `seed-catalog/skills/label/SKILL.md`: `user-invocable: true` |
| `disable-model-invocation` | `true` stops Claude from loading the skill automatically; it remains user-invokable. | `orchard-care/skills/row-review/SKILL.md` |
| `context` / `agent` / `background` | `context: fork` runs the skill in a subagent context; `agent` chooses the subagent type; `background` controls waiting. | Documented |
| `model` / `effort` | Per-skill model/effort for a `/name` run (or the forked subagent). | Documented |
| `hooks` | Hooks scoped to the skill. | `orchard-care/skills/pest-check/SKILL.md` |
| `paths` | Path globs that activate the skill. | Documented; not observed in the local files |
| `license` / `compatibility` / `version` | Metadata; not a loading decision. | `pdf` (`license`), `built-in-browser` (`compatibility`), `example-skill` (`version`) |

Two listing-specific limits matter more than the rest:

- `description` + `when_to_use` is capped at **1,536 characters** per entry (`skillListingMaxDescChars` is configurable).
- The whole listing has a **character/token budget**, by default **1% of the model context window**. The docs say it drops descriptions starting with the least-used skills; every skill name remains. `skillListingBudgetFraction` or `SLASH_COMMAND_TOOL_CHAR_BUDGET` changes it. See <https://code.claude.com/docs/en/skills#skill-descriptions-are-cut-short>.

### 1.3 Progressive disclosure

This is exactly the two-stage model the CLI documents:

1. **Session start:** the CLI sends a listing of every skill name plus as many descriptions as fit the budget. In `f0e1d2c3-0000-4000-8000-000000000003` the `skill_listing` attachment was **28,800 characters**, **96 entries**, **`skillCount: 96`**, `isInitial: true`, with a `names` array and per-skill `digests`. Twenty-eight of the 96 entries were **name-only** (20 `seed-catalog:*` and 8 `anthropic-skills:*` entries), consistent with the budget dropping the least-used descriptions. The listing content begins:

   ```text
   - garden-tools:prune: Plan the winter pruning of a row, tree by tree, with the reason for every cut
   - garden-tools:graft: Choose or check a graft for a young tree. Use when deciding between rootstocks...
   ...
   - anthropic-skills:pdf
   - anthropic-skills:pptx
   ```

2. **On invocation:** only the invoked skill’s rendered `SKILL.md` body enters the conversation, as a single user message. It persists across later turns; the CLI does not re-read the file. Re-invoking identical content adds a short “already loaded” note; changed content is appended again. After compaction, the most recent invocation of each skill is re-attached within a 5,000-token-per-skill / 25,000-token combined budget. See <https://code.claude.com/docs/en/skills#skill-content-lifecycle>.

3. **Supporting files:** the body can point to `REFERENCE.md`, `FORMS.md`, scripts, etc. Those are read on demand from the skill directory, not sent at session start. `pdf/SKILL.md` says “For advanced features… see REFERENCE.md. If you need to fill out a PDF form, read FORMS.md.”

The size difference is the point: the `docs` body was **420 characters**; the `pdf` body was **7,700 characters**; the `claude-api` body was **107,700 characters**. The listing cost stays ~9.6k tokens regardless; the body cost appears only when the skill is used and then persists in `Messages`.

### 1.4 What the model receives at session start

The real session started with an attachment entry, before the first assistant turn:

```json
{
  "type": "attachment",
  "attachment": {
    "type": "skill_listing",
    "content": "- garden-tools:prune: ...\n- garden-tools:graft: ...\n...",
    "skillCount": 96,
    "isInitial": true,
    "names": ["garden-tools:prune", "garden-tools:graft", "..."],
    "digests": ["0a1b2c3d4e5f6071", "..."]
  }
}
```

The CLI folds that listing into the first **system-role** request content. In the app-project session `f0e1d2c3-0000-4000-8000-000000000005` the `api-request-blob` with `role: "system"` contains:

```text
The following skills are available for use with the Skill tool:

- garden-tools:prune: Plan the winter pruning of a row...
- garden-tools:graft: Choose or check a graft for a young tree...
...
```

That system-role block was **42,000 characters**; the listing began at character 11,000. In that same session the static `api-request-shape.shape.system` has only 3 blocks / 6,900 characters and does **not** contain the listing. So the listing is not in the static system prompt object the app could inspect; it is in the session-start attachment / folded system message.

`system/init` separately reports the skill **names** (`skills`, 95–96 entries), the slash-command names (138–139), tools (including `Skill`), and plugins. `initialize.commands` (captured at spawn; see `reports/slash-commands-and-mcp-discovery.md`) has the richer catalog: 139 commands, 55 `builtin`, about 66,000 characters, with `name`, `description`, `argumentHint`, optional `aliases`, optional `builtin`. Examples:

```json
{"name":"docs","description":"docs (editable docs ... )","argumentHint":"","aliases":["anthropic-skills:docs"]}
{"name":"garden-tools:prune","description":"(garden-tools) Plan the winter pruning of a row...","argumentHint":"<row, tree or variety to plan>"}
{"name":"deep-research","description":"Deep research harness — ... (dynamic workflow)","argumentHint":"","builtin":true}
```

The app already requests `initialize` at spawn and **discards the response** (`app/server/live-session.mjs:462-476`). That response is the best source for a composer picker or skill library; it is not the same thing as the model-facing listing, because the listing budget may have dropped descriptions.

### 1.5 Token and cost accounting

`/context` in `f0e1d2c3-0000-4000-8000-000000000003` reported a **40,000-token** used context:

| Category | Tokens | Share of used |
|---|---:|---:|
| System prompt | 3,600 | 9.0% |
| System tools | 7,200 | 18.0% |
| MCP tools | 1,200 | 3.0% |
| MCP server instructions | 800 | 2.0% |
| Custom agents | 1,200 | 3.0% |
| Memory files | 1,000 | 2.5% |
| **Skills** | **9,600** | **24.0%** |
| Messages | 15,400 | 38.5% |

The `Skills` total is exactly the sum of `contextUsage.skills` (96 entries):

| Source | Entries | Tokens |
|---|---:|---:|
| Plugin | 72 | 6,240 |
| Built-in | 12 | 2,400 |
| claude.ai synced | 12 | 960 |
| **Total** | **96** | **9,600** |

Names in `contextUsage.skills` are not uniform: most synced skills are short (`docs`), but `deep-research` appears as `anthropic-skills:deep-research`, and the snapshot still contains `leaf-press` although that directory is now in `.trash`. A picker or library needs an alias map; do not join on `name` alone.

Most expensive listing entries: `dataviz` 450, `code-review` 420, `claude-api` 360, `docs` 310, `built-in-browser` 250. Cheapest are name-only `seed-catalog` skills at 4–6 tokens. The 72 plugin skills are 75% of the entries but 65% of the tokens; the 12 built-ins are 25% of the tokens because their descriptions are longer.

The budget fits: **9,600 / 1,000,000 = 0.96%**, essentially the default 1% listing budget. The 28,800-character listing tokenizes to 9,600 tokens (3.00 chars/token). This is consistent with the docs’ statement that `/context` reports the budgeted listing, not the unbudgeted text.

**Cost:** the CLI does not report a separate skill cost. The listing is part of the cached system prefix and is billed at the model’s normal input/cache rates. At the locally cached Fable 5.2 list rates (`~/.claude.json` `additionalModelCostsCache`): cache read **$0.20/M** → **≈$0.002 per request** for 9,600 tokens; cache write **$10/M** → **≈$0.10 once**. These are derived estimates, not CLI-attributed costs. The body cost is separate and lands in `Messages`, not `Skills`; the `claude-api` body alone was 107,700 characters. For scale, the two-turn probe behind the `/context` numbers cost **$0.50** in total (`notes/MODEL-CONTEXT-NOTES.md` §8); that is the whole session, not the skill listing.

**Drift:** the listing is not stable. Session `…0003` (30 Nov) had 96 entries / 28,800 chars; session `…0001` (15 Nov) had 102 entries / 28,950 chars. Treat any cached catalog as a snapshot.

### 1.6 What the app retains from loading

The replay loader keeps only `user`, `assistant` and `system/compact_boundary` entries:

- `app/server/session-loader.mjs:396-400` returns early for every other entry, and skips `isSidechain` and `isMeta`.
- Therefore the `skill_listing` attachment and the `isMeta` skill body never reach `buildModel`.
- The `system/init` entry is dropped too, so a replayed session has no skill catalog.
- The loader does preserve the `Skill` tool_use and its `tool_result`; it also preserves `user.toolUseResult` on the event (`app/server/session-loader.mjs:424-475`).
- `app/server/session-index.mjs:219-246` indexes every project under `~/.claude/projects`, so a skill-bearing session from another project is loadable by id. That is how the sample project’s screenshot was captured.

For live sessions, the app writes the prompt to stdin and the CLI does the loading (`app/server/live-session.mjs:344-390`). There is no app-side skill registry.

---

## 2. Usage

### 2.1 The two wire paths

#### A. Model-invoked `Skill` tool

From `f0e1d2c3-0000-4000-8000-000000000001` (project `orchard`, model `claude-fable-5-2`):

```json
{
  "type": "assistant",
  "message": {
    "model": "claude-fable-5-2",
    "content": [
      {
        "type": "tool_use",
        "id": "toolu_01Orchard...",
        "name": "Skill",
        "input": { "skill": "anthropic-skills:docs" }
      }
    ]
  }
}
```

The tool result is short — it is **not** the skill body:

```json
{
  "type": "user",
  "message": {
    "content": [
      {
        "type": "tool_result",
        "tool_use_id": "toolu_01Orchard...",
        "content": "Launching skill: anthropic-skills:docs"
      }
    ]
  },
  "toolUseResult": { "success": true, "commandName": "anthropic-skills:docs" }
}
```

The body follows as a hidden meta user entry, linked by `sourceToolUseID`:

```json
{
  "type": "user",
  "isMeta": true,
  "sourceToolUseID": "toolu_01Orchard...",
  "message": {
    "role": "user",
    "content": [
      {
        "type": "text",
        "text": "Base directory for this skill: C:\\Users\\dev\\.claude\\skills\\synced\\...\\docs\n\nEverything about docs is served by the docs connector — ..."
      }
    ]
  }
}
```

On the wire the model sees the short `Launching skill:` tool result followed by a separate user message containing the body — not a tool result containing the body.

Observed body sizes: `docs` **420 chars**, `pdf` **7,700 chars**, `claude-api` **107,700 chars** (a second `claude-api` call with different args was **107,600 chars**). The body is the rendered `SKILL.md` after frontmatter removal and dynamic-context substitution.

Input fields observed across the corpus: `skill` (required string) and optional `args` (string). No plugin or command field. Examples:

```json
{"skill":"anthropic-skills:built-in-browser"}
{"skill":"claude-api","args":"Check the model name in the harvest script..."}
{"skill":"code-review","args":"12"}
```

#### B. Slash-command invocation

Live test session `f0e1d2c3-0000-4000-8000-000000000004` (model `claude-haiku-5-5`) typed `/pdf`. The CLI canonicalised it to `/anthropic-skills:pdf` and wrote this user message:

```text
<command-message>anthropic-skills:pdf</command-message>
<command-name>/anthropic-skills:pdf</command-name>
<command-args>Do not call any tools and do not read any files. Reply with exactly: pdf-loaded</command-args>
```

Then a hidden meta user message followed with the **7,700-character** body starting `Base directory for this skill: ...\n\n# PDF Processing Guide`. There was **no `Skill` tool call and no `tool_result`**. The model replied `pdf-loaded`; the turn cost `$0.003`.

This is the important distinction for the app: a slash skill is a prompt expansion, not a tool invocation. A UI that only special-cases `tool_use.name === "Skill"` will not see it. The same session's `system/init` reported 95 skills and 138 slash commands; `init.slash_commands` contains `anthropic-skills:pdf`, not `pdf`. The `/pdf` alias came from `initialize.commands`.

The app's Markdown renderer strips the unknown command tags and keeps their contents plus line breaks (`app/src/markdown.ts:4-9`, `marked` with `breaks: true`, then DOMPurify), so the user sees:

```text
anthropic-skills:pdf
/anthropic-skills:pdf
Do not call any tools and do not read any files. Reply with exactly: pdf-loaded
```

as ordinary user text.

#### C. Plugin namespacing and aliases

No plugin-namespaced `Skill` call was present in the local corpus (all observed calls were built-in or `anthropic-skills:` synced skills). Plugin namespacing is nevertheless explicit in the listing and command catalog:

- `garden-tools:prune`, `garden-tools:graft`, `seed-catalog:label` are plugin skills.
- `initialize.commands` has `garden-tools:prune` with alias `prune`.
- Synced skills have command aliases: `docs` ↔ `anthropic-skills:docs`; `pdf` ↔ `anthropic-skills:pdf`.
- `/pdf` resolves to `/anthropic-skills:pdf` even though `init.slash_commands` contains the full name and `initialize.commands` contains the short name.

A picker/library must normalise at least three identifiers: the command name (`docs`), the listing name (`anthropic-skills:docs`), and the `/context` skill name (`docs`, `source: syncedSkills`). `contextUsage.skills` uses short names for synced skills; `skill_listing.names` uses the namespaced name.

### 2.2 Real session evidence

| Session | Project / model | Skill(s) | What it proves |
|---|---|---|---|
| `f0e1d2c3-0000-4000-8000-000000000001` | `orchard`, `claude-fable-5-2` | `anthropic-skills:docs` | Model-invoked `Skill` tool; 420-char body; app screenshot |
| `f0e1d2c3-0000-4000-8000-000000000002` | `harbor`, `claude-opus-5-5` | `claude-api` twice | Multiple skills in one session; 107,700- and 107,600-char bodies; re-invocation with different args |
| `f0e1d2c3-0000-4000-8000-000000000003` | Skein repo, `claude-fable-5-2` | none | `/context` Skills = 9,600 tokens; 96-entry listing |
| `f0e1d2c3-0000-4000-8000-000000000004` | Temp cwd, `claude-haiku-5-5` | `/pdf` → `anthropic-skills:pdf` | Slash path: no `Skill` tool, body injected, cost $0.003 |
| `f0e1d2c3-0000-4000-8000-000000000005` | Skein app, `claude-fable-5-2` | none | `skill_listing` 28,800 chars; system-role listing text; tool list includes `Skill` |

Corpus scan: the kinds of `Skill` call seen were `anthropic-skills:built-in-browser`, `claude-api` with two different args, `anthropic-skills:docs`, and `code-review` with an argument. Skills are not theoretical; they are in real sessions, and the app currently renders all of them generically.

### 2.3 App rendering trace

```
~/.claude/projects/<slug>/<id>.jsonl
  └─ session-index.mjs        title / cwd / cost / model
  └─ session-loader.mjs       keeps user + assistant; drops skill_listing, isMeta body, system/init
       └─ model.ts            ToolEntry { kind:'tool', name:'Skill', input:{skill,args}, result:{text,...} }
            └─ Transcript.tsx EntryList -> ToolGroup (if adjacent tools) -> ToolRow
                 └─ ToolRow    "TOOL  Skill  {"skill":"..."}  OK"
                      └─ expanded: "RESULT 1 LINES  Launching skill: ..."
            └─ SessionMinimap  data-mm-tool="Skill" -> toolType() -> "other"
       └─ ContextStatus.tsx  used / window only; no categories
```

Exact code evidence:

| Step | File / lines | Behaviour |
|---|---|---|
| Replay filtering | `app/server/session-loader.mjs:396-400` | Only `user`, `assistant`, `system/compact_boundary`; skips `isMeta` and all attachments |
| Tool-result text | `app/server/session-loader.mjs:408-421` | Only extracts the `<usage>subagent_tokens…` block; no skill parsing |
| Prompt detection | `app/server/session-loader.mjs:437-475` | Keeps the user prompt/tool result; does not keep the meta body |
| Tool entry | `app/src/model.ts:925-943` | Every non-`Task`/`Agent` tool becomes `kind:'tool'`; `Skill` gets no special case |
| Result attach | `app/src/model.ts:997-1014` | `toolResultView` → text `"Launching skill: ..."`, `isError:false`, `asyncLaunched:false` |
| Result view | `app/src/model.ts:762-775` | Text from `tool_result.content`; `toolUseResult` is kept raw on the event but not surfaced on the entry |
| Input summary | `app/src/format.ts:13-47` | No `Skill` case; falls through to `JSON.stringify(input)` at lines 42-44, then 150-char truncation |
| Tool row | `app/src/components/Transcript.tsx:1081-1235` | `tool-kind` = “tool”, `tool-name` = “Skill”, summary = JSON, result state = “ok”; expanded body = result text |
| Grouping | `app/src/components/Transcript.tsx:436-467`, `567-690` | Consecutive tools/thoughts become a collapsed group; header summary is `Skill ×1 · …`; individual row hidden until expanded |
| Minimap | `app/src/components/SessionMinimap.tsx:177-195`, `227-241` | `toolType('Skill')` falls through to `other`; no skill tone; band label is the tool name |
| Context meter | `app/src/model.ts:576-625` | Uses prompt tokens and `modelUsage.contextWindow`; ignores `context_usage` |
| Context popover | `app/src/components/ContextStatus.tsx:449-486` | Shows `used / window`, session, model, effort; no Skills/category row |
| Types | `app/src/types.ts:233-253` | `ResultEvent.local_command` exists; no `context_usage`/skill types |
| Slash prompt | `app/server/session-loader.mjs:352-381` | `<command-message>` is not treated as internal; the prompt survives to `Markdown`, which strips the tags and keeps the text |
| Title | `app/server/session-index.mjs:73-81`, `89-101` | `looksInternal` drops any prompt starting `<`; a slash-skill prompt starts `<command-message>`, so the title falls back to “Untitled session” |

There is **no skill-specific code anywhere** in `app/src`, `app/server` or `app/electron` — `rg -i skill` returns 0 matches. There is also no skill invocation in the mock gallery or storybook; `brand/context-card.html` is the only prior art, and it only mocks a `Skills` **category** (static `10k`, `1.0%` at lines 1008 and 1042-1044), not a skill invocation.

### 2.4 What the user sees today

**Model-invoked skill (project `orchard`).** At rest the skill is inside a collapsed tool group. The group header reads `4 CALLS · TOOL CALLS · Skill ×1 · mcp__seedbank__plan ×2 · mcp__seedbank__batch ×1`; expanding it shows a **30px-high** generic row (`706px` wide at 1440, `686px` at 800):

```text
TOOL   Skill   {"skill":"anthropic-skills:docs"}   OK
```

Expanding the row shows:

```text
RESULT   1 LINES
Launching skill: anthropic-skills:docs
```

That is the entire skill experience: a tool name, a JSON input, and a one-line result. There is no skill name, no plugin/source, no args, no body, no “loaded” state beyond `OK`, and no cost.

Screenshots (1440×1000 and 800×1000, 1×):

| File | Contents |
|---|---|
| `reports/skill-loading/01b-skill-row-crop-1440.png` | Collapsed group + `TOOL Skill {"skill":"anthropic-skills:docs"} OK` |
| `reports/skill-loading/02b-skill-expanded-crop-1440.png` | Expanded `RESULT 1 LINE Launching skill: …` |
| `reports/skill-loading/03-context-popover-1440.png` | Context popover `90k / 1M 9%`, no `Skills` row |
| `reports/skill-loading/01b-skill-row-crop-800.png` | Same row at 800 wide |
| `reports/skill-loading/04-session-overview-1440.png` | Session at rest, tool group collapsed, with minimap; no skill tone |

**Slash invocation (live Haiku session).** The app shows the command text as three ordinary user lines, then the assistant reply. It shows **0 tool rows**; `MSGS 2`, `TURNS 1`, `COST $0.01`, `TOKENS 22k`; the title is **“Untitled session”**. The context popover shows `22k / 1M 2.2%` and no `Skills` row.

| File | Contents |
|---|---|
| `reports/skill-loading/05-slash-skill-1440.png` | `/pdf` command lines, `pdf-loaded`, no tool row, “Untitled session” |
| `reports/skill-loading/05-slash-skill-800.png` | Same at 800 wide |
| `reports/skill-loading/06-slash-context-1440.png` | `22k / 1M 2.2%`, no `Skills` row |

The app header cost is `$0.01` because `formatCost` rounds up to cents (`app/src/format.ts:96-102`); the exact CLI cost is `$0.003`.

---

## 3. Customization

### 3.1 What can be customized today without app changes

All of this is CLI/skill-side, not app-side:

| Lever | Where | Effect |
|---|---|---|
| Skill files | `~/.claude/skills/<name>/SKILL.md`, `.claude/skills/<name>/SKILL.md`, plugin `skills/<name>/SKILL.md` | Add/remove skills, change body, supporting files |
| Descriptions | `description`, `when_to_use` | Change the listing text and automatic triggering; capped at 1,536 chars per entry |
| Invocation controls | `user-invocable`, `disable-model-invocation` | Hide from `/`, or stop automatic invocation while keeping `/name` |
| Tool grants | `allowed-tools`, `disallowed-tools` | Pre-approve/remove tools while the skill is active |
| Execution shape | `context: fork`, `agent`, `background`, `model`, `effort`, `hooks`, `paths` | Subagent execution, model/effort, path-specific activation |
| Location | personal / project / nested / `--add-dir` / plugin / claude.ai sync | Which sessions see the skill; precedence and namespacing |
| Plugin packaging | `<plugin>/.claude-plugin/plugin.json` + `skills/` | Namespaced `/plugin:skill`, enable/disable via plugin |
| Listing budget | `skillListingBudgetFraction` (e.g. `0.02`), `SLASH_COMMAND_TOOL_CHAR_BUDGET` | Raise/lower the listing budget |
| Description cap | `skillListingMaxDescChars` | Change the per-entry 1,536-char cap |
| Listing overrides | `skillOverrides` (`off`, `name-only`, `user-invocable-only`) | Hide a skill or list it without a description |
| Bundled/sync switches | `disableBundledSkills`, `syncClaudeAiSkills` | Turn bundled skills off; stop claude.ai sync |
| Shell execution | `disableSkillShellExecution` | Stop `!` commands in skill bodies |
| CLI flags | `--add-dir`, `--setting-sources`, `--disable-slash-commands` | Add skill roots, restrict settings, disable all slash commands/skills |

The inspected account has **no skill-related keys** in `~/.claude/settings.json`; the default 1% budget applies. The app does not expose any of these settings.

### 3.2 What the app could add without owning the loader

| Addition | Data source | Feasibility | Caveat |
|---|---|---|---|
| **Dedicated skill invocation card** | `ToolEntry.name === 'Skill'`, `input.skill`, `input.args`, `result.text`, `toolUseResult.commandName` | **High** | No body; only the one-line “Launching skill” result. Keep the generic row for unknown tools |
| **Slash-skill chip** | User `message.content` string; parse `<command-message>` / `<command-name>` / `<command-args>` | **High** | Format is internal; fall back to plain text. Also fixes the “Untitled session” title |
| **Context `Skills` row** | `context_usage.categories` (live synthetic assistant) / `contextUsage.categories` (disk `system/local_command`) | **Medium** | Only after `/context`; replay loader drops `system/local_command`; `/context` appends ~2–3k tokens, don’t poll |
| **Per-skill token list** | `contextUsage.skills[]` (`name`, `source`, `plugin_name`, `tokens`) | **Medium** | Only after `/context`; names differ from listing (`docs` vs `anthropic-skills:docs`); no dollar cost |
| **Composer `/` skill picker** | `initialize.commands` (139 entries, descriptions, aliases, `argumentHint`), `init.skills`, `init.plugins` | **Medium-High** | Requires capturing `initialize` (currently discarded at `live-session.mjs:462-476`); classification is app-side; draft sessions need a cache |
| **Loaded/used marker** | `Skill` tool result / `toolUseResult.commandName`; group summary | **High** | “Loaded” means the tool result arrived; the body is not proof in the stream |
| **Minimap skill tone** | Existing `data-mm-tool="Skill"`; add a `skill` band tone | **High** | Pure presentation; no new data; one legend entry |
| **Skill library / search** | `skill_listing.names`/`skillCount`/`digests` (disk), `initialize.commands`, `contextUsage.skills`, plugin manifests | **Medium** | Replay loader drops the listing; live stream has no listing; needs a server catalog/cache |
| **Skill body / detail** | `isMeta` body with `sourceToolUseID`, or the skill file on disk | **Low-Medium** | Requires a loader change to retain meta entries or a file read; body is not in the live stream; paths/instructions need escaping |
| **Exact per-skill cost** | None | **Low** | CLI only gives aggregate usage/cost; per-skill tokens only after `/context`; dollar attribution would be an estimate |
| **Per-skill history** | Scan JSONL for `"name":"Skill"` tool uses; `contextUsage.skills` | **Low-Medium** | Expensive over every stored session; cross-project; body not included; snapshot drift |

### 3.3 Hard constraints

- **The app does not own loading.** The CLI discovers, budgets, injects and invokes. The app cannot add/remove skills, reorder the listing, change descriptions, raise the budget, or choose what the model sees. It can only render what happened or pass through CLI/config settings.
- **The listing is model-facing, not app-facing.** The app has no listing in replay (`session-loader` drops the attachment), and the live stream we captured (slash-only) had none. A picker must use a server-cached `initialize.commands` / `init.skills` catalog, not assume the listing text is in the event stream.
- **The body is disk-only.** `isMeta: true` user entries carry the rendered `SKILL.md`; the replay loader drops them. The live stream we captured did not carry the body. A body card is a loader/server feature, not a pure renderer feature.
- **A slash skill is not a `Skill` tool call.** It is a user message expansion plus a meta body. An app that only looks for `Skill` misses it; an app that parses the command XML must accept that the format is internal and version-coupled.
- **Descriptions may not be what the model saw.** The 96-entry listing had 28 name-only entries; `initialize.commands` still has their full descriptions. A picker can show a description the model never received, and automatic triggering may be weaker. Don’t present the picker description as “what the model sees” without checking the listing.
- **Tokens are not cost.** `Skills` is a context category; the body is in `Messages`; per-skill dollar cost is not exposed. Any badge must say “tokens” or “estimated”, not exact money.
- **Multiple skills are normal.** Every invocation adds a body message; the `harbor` session had two `claude-api` bodies (107,700 and 107,600 chars). The app can show multiple rows, but grouping currently hides them inside a collapsed tool group.
- **Compaction changes the story.** The CLI re-attaches up to 5,000 tokens of each recently invoked skill, 25,000 tokens combined. A skill can be “loaded” but truncated after compaction; don’t assume the full body persists forever.
- **Privacy/security.** Bodies can contain absolute paths, instructions, scripts and `allowed-tools` grants. If the app ever shows a body, sanitize it, don’t execute `!`/`@` content, and don’t treat it as trusted UI copy.

**Knowable where**

| Fact | Live event stream | Disk / system prompt | App today |
|---|---|---|---|
| Skill names / command catalog | `system/init.skills`, `slash_commands`; `initialize.commands` control response | `skill_listing.names`; `initialize` probe artifacts | `initialize` discarded; `init` dropped on replay |
| Listing text / descriptions | Not observed on stdout; `init` has names only | `skill_listing.content`; folded system-role block | Dropped (replay); no picker |
| `Skill` call and short result | `assistant` tool_use + `user` tool_result | Same in JSONL | Generic `ToolRow` |
| Full skill body | Not observed in captured stdout | `isMeta` user entry with `sourceToolUseID` | Dropped by loader |
| `Skills` total / categories | `context_usage` on synthetic assistant after `/context` | `system/local_command.contextUsage` | Ignored / dropped |
| Per-skill tokens | `context_usage.skills[]` after `/context` | `contextUsage.skills[]` | Ignored |
| Session cost | `result.total_cost_usd` | `cost-state.totalCostUSD` | Header cost, cents-rounded |
| Slash invocation | `user` string with command tags | Same; meta body follows | Plain user text; no skill marker |

### 3.4 What breaks if the CLI changes

| Assumption | Current evidence | Failure mode | Mitigation |
|---|---|---|---|
| `Skill` is the tool name | Assistant calls in the corpus; `init.tools` includes `Skill` | A rename hides the skill from a name-based card; generic row still works | Treat `Skill` as an enhancement; keep generic fallback |
| Input is `{skill, args?}` | All observed calls | A new field/name breaks the card’s title/args | Read `input.skill`/`input.args` defensively; fall back to JSON |
| Result text starts `Launching skill: ` | docs/claude-api | “Loaded” detection fails | Prefer `toolUseResult.commandName` if available; else show the result verbatim |
| Body is an `isMeta` user entry with `sourceToolUseID` | docs/claude-api | Body association lost; no body card | Don’t make body a core feature; version-gate any loader retention |
| `skill_listing` has `content`/`names`/`skillCount` | 96-entry snapshot | Library loses names/descriptions | Cache `initialize.commands` + `init.skills` as fallback |
| `contextUsage.skills[]` has `name`/`source`/`tokens` | `/context` snapshot | Token breakdown disappears | Treat as optional; show total-only when absent |
| `initialize.commands` has descriptions/aliases | 139-command probe | Picker loses descriptions/aliases | Fall back to `init.skills` names |
| Slash prompt uses `<command-message>`/`<command-name>`/`<command-args>` | live `/pdf` | Chip parser fails; raw command text remains | Only style when the pattern matches; never hide unknown text |
| Listing budget is 1% / descriptions drop | 9,600 tokens; 28 name-only entries | App assumes all descriptions are visible | Read `/context` total; label picker descriptions as catalog text |

### 3.5 Verdict

**Can we customize skill loading? No, not meaningfully in the app.** The app can expose CLI settings or edit skill files on the user’s behalf, but that is a settings/file editor, not ownership of the loader. The CLI decides what loads, the listing budget, the body, invocation and permissions.

**Can we customize usage presentation? Yes.** The model-invoked path gives the app a clean `Skill` tool entry with a name, args and a result; the slash path gives a user message with command metadata. Neither requires the loader. A first-class skill row/card, a slash chip, a minimap tone, a loaded marker and a composer picker are all feasible. A `Skills` context row and a per-skill token list are feasible when `contextUsage` exists, with the replay caveat. A body card and exact per-skill cost are not cleanly available; treat them as later, server-side, version-gated work.

---

## 4. Prototype directions

These are directions for a later `brand/*.html` study, not production changes. Use static fixtures from the sessions above; no network, CLI or model calls in the prototype.

### 4.1 Ranked directions

| Rank | Direction | Data it needs | Feasibility | Sketch |
|---:|---|---|---|---|
| 1 | **Skill invocation card** | `entry.name === 'Skill'`; `input.skill`; `input.args`; `result.text`; optionally `toolUseResult.commandName` | **High** | Replace the generic `TOOL Skill {json} OK` row with a `SKILL` kicker, the skill name, an args line, a `loaded` pill and the expandable result. Keep the generic row for unknown tools. No body needed. |
| 2 | **Slash-skill chip + title** | User `message.content` string; `<command-name>`, `<command-args>` | **High** | Render `/anthropic-skills:pdf` as a skill chip with args, not three raw lines. Derive a session title from the command/args so the session is not “Untitled session”. Parser is version-coupled; fall back to plain text. |
| 3 | **Context `Skills` row** | `contextUsage.categories` / `contextUsage.skills`; total used/window | **Medium** | Add `Skills 9.6k · 24%` to the context popover, expandable to the top skill token rows. Only when `/context` data exists; the existing `brand/context-card.html` already mocks `Skills 10k · 1.0%` at lines 1008/1042-1044. Replay needs a loader change to retain `system/local_command`. |
| 4 | **Composer `/` skill picker** | `initialize.commands` (`name`, `description`, `argumentHint`, `aliases`); `init.skills`; `init.plugins` | **Medium** | A popover above the composer listing user-invocable skills with source badges (`built-in`, `plugin`, `claude.ai sync`), description and argument hint. Insert `/name `; do not invoke. Fixed height/overlay so the composer does not reflow. Draft sessions need a cached catalog. |
| 5 | **Minimap skill tone** | Existing `data-mm-tool="Skill"`; add `skill` to `ToolType`/`TYPE_WORD` | **High** | A distinct `skill` band/legend entry instead of `other`. Pure presentation; no new data; small enough to land with #1. |
| 6 | **Skill library / history** | `initialize.commands` / `init.skills`; `skill_listing.names` (disk); `contextUsage.skills`; scan `Skill` tool uses | **Low-Medium** | A read-only panel: search/filter by source, description, last used, listing tokens, “used in this session”. Body is excluded. Session scanning is the expensive part; tokens only after `/context`. |

### 4.2 What each direction would prove

1. **Skill card** — that a skill is a first-class action, not a tool with a JSON blob. This is the highest-value, lowest-risk slice because the data is already in `ReplayModel`.
2. **Slash chip** — that the app can distinguish “the model loaded a skill” from “the user asked for a skill” without pretending a `Skill` tool call happened. It also fixes the title bug for slash sessions.
3. **Context row** — that the 9.6k-token listing is visible rather than buried in `90k / 1M`. The brand context card already proves the visual language; the production popover just does not use the `contextUsage` data.
4. **Picker** — that skills can be discovered without the app owning discovery. It uses the `initialize` catalog the CLI already sends and the app already throws away.
5. **Minimap tone** — that the map can show “skill” as a kind of work, not just `other`; cheap, but not a standalone study.
6. **Library/history** — that per-skill usage can be inspected over time. It is the most speculative because it needs session scans and cannot show the body or exact cost.

### 4.3 What not to prototype yet

- A “skill editor” or loader inside the app: that is owning the CLI’s job and would need file writes, trust, validation and reload semantics.
- A body viewer that claims to be live: the body is disk-only in the captured paths. A prototype can show a static body, but the production data path does not exist.
- A per-skill dollar badge: tokens are available (after `/context`), dollars are not attributable.
- A picker that presents `initialize.commands` descriptions as the model’s listing: the listing budget may have dropped them. Label them “catalog description” or show the listing state separately.

---

## 5. Paid test

This was the only paid call. It was run under the user’s budget authorization, Haiku only, with a **$0.20** guard.

| Item | Value |
|---|---|
| Session | `f0e1d2c3-0000-4000-8000-000000000004` |
| Model | `claude-haiku-5-5` |
| Skill | `/pdf` → `/anthropic-skills:pdf` |
| Cwd | `C:\Users\dev\AppData\Local\Temp\skill-loading-live` (temp; no repo files touched) |
| Command | `claude -p "/pdf Do not call any tools and do not read any files. Reply with exactly: pdf-loaded" --model claude-haiku-5-5 --session-id f0e1d2c3-0000-4000-8000-000000000004 --output-format stream-json --verbose --max-budget-usd 0.20` |
| Result | `pdf-loaded`, 1 turn, exit 0 |
| Cost | **$0.003** (`total_cost_usd`) |
| Usage | input 3, cache creation 7,900, cache read 14,100, output 8 → **22,003 prompt tokens** |
| Wire | command message + meta body (**7,700 chars**); **no `Skill` tool call**; no `skill_listing` attachment in this slash-only run |
| App | `http://localhost:5173/?session=f0e1d2c3-0000-4000-8000-000000000004`; title “Untitled session”; 0 tool rows; header `$0.01` / `22k`; context `22k / 1M 2.2%` |
| Screenshots | `reports/skill-loading/05-slash-skill-1440.png`, `05-slash-skill-800.png`, `06-slash-context-1440.png` |

This work started no long-lived process; the CLI exited after the turn. The app server at `localhost:5173` was already running and was left untouched.

---

## 6. Evidence index

### 6.1 Sessions

| Session | Where | Use |
|---|---|---|
| `f0e1d2c3-0000-4000-8000-000000000001` | `~/.claude/projects/c--work-orchard/` | `Skill` tool call, `docs` body, app screenshots |
| `f0e1d2c3-0000-4000-8000-000000000002` | `~/.claude/projects/c--work-harbor/` | Two `claude-api` calls; 107k bodies |
| `f0e1d2c3-0000-4000-8000-000000000003` | `~/.claude/projects/c--work-skein/` | `/context` 40,000 / Skills 9,600; 96-entry listing |
| `f0e1d2c3-0000-4000-8000-000000000004` | `~/.claude/projects/C--Users-dev-AppData-Local-Temp-skill-loading-live/` | Live slash `/pdf`; cost |
| `f0e1d2c3-0000-4000-8000-000000000005` | `~/.claude/projects/c--work-skein-app/` | Listing in system-role content; tool list incl. `Skill` |

### 6.2 Files and controls

- `app/server/session-loader.mjs` — replay filtering; `isMeta`/attachment drop.
- `app/server/session-index.mjs` — all-project index; title skip for `<command-message>`.
- `app/server/live-session.mjs` — spawn/send path; `initialize` response discarded at 462-476.
- `app/src/model.ts` — `ToolEntry` for every non-agent tool; context meter ignores `context_usage`.
- `app/src/format.ts` — no `Skill` input formatter; JSON fallback; cost ceiling.
- `app/src/components/Transcript.tsx` — `ToolRow`, tool groups, generic tool kind.
- `app/src/components/SessionMinimap.tsx` — `toolType('Skill') → other`.
- `app/src/components/ContextStatus.tsx` — used/window popover; no Skills row.
- `app/src/types.ts` — no `context_usage`/skill types.
- `brand/context-card.html:1008,1042-1044` — static `Skills 10k / 1.0%` prior art.
- `reports/slash-commands-and-mcp-discovery.md` — `initialize.commands` / prompt-vs-local classification.
- `notes/MODEL-CONTEXT-NOTES.md` — `/context` categories and context formula.
- Official docs: <https://code.claude.com/docs/en/skills> (locations, frontmatter, listing budget, lifecycle).

### 6.3 Screenshots

All at `reports/skill-loading/`, captured at 1×. They were retaken on 26 December 2026
in headless Chromium from the fixture server, with made-up sessions of the same shape. The
app had changed since the study: the status word reads “on disk” because no process ran,
MCP names in the group header are shortened, and the row widths differ slightly.

- `01-skill-row-1440.png` / `01b-skill-row-crop-1440.png`
- `01-skill-row-800.png` / `01b-skill-row-crop-800.png`
- `02-skill-expanded-1440.png` / `02b-skill-expanded-crop-1440.png`
- `02-skill-expanded-800.png` / `02b-skill-expanded-crop-800.png`
- `03-context-popover-1440.png` / `03-context-popover-800.png`
- `04-session-overview-1440.png` / `04-session-overview-800.png`
- `05-slash-skill-1440.png` / `05-slash-skill-800.png`
- `06-slash-context-1440.png` / `06-slash-context-800.png`

### 6.4 Limits

- No live stdout capture of a **model-invoked** Skill body. The body evidence is disk (`isMeta`), not the live event stream.
- No `/context` run in the live slash session; the 22,003 prompt tokens are not split into listing vs body.
- No plugin-namespaced `Skill` call was observed; plugin namespacing is from the listing/commands, not a call.
- The repo and personal roots contain no user-authored project/personal skills; the observed catalog is bundled, plugin and claude.ai-synced.
- The app was already running; the screenshots (since retaken, see 6.3) show sessions read from disk, not a live streaming capture.
- Counts are snapshots at 2.1.327; the listing drifts between sessions and CLI versions.
