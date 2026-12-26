# Reports

Project reports live here, not in a temp folder. The folder is the source of
truth; `index.html` is generated from it.

## Current reports

- `test-coverage.md` — what `TEST-COVERAGE-PLAN.md` changed: test results and
  coverage before and after, which test catches each of M1 to M4, the mutation
  recipes, the functions the Playwright suite still never calls and why, and the
  findings repaired and still open.
- `skill-loading.md` — how Claude Code `SKILL.md` skills load, how a `Skill` call
  and a slash invocation appear on the wire and in Skein, what the Skills context
  row costs, and what the app can and cannot present without owning the loader.
- `tooltips.md` — one shared `Tooltip` replaces every native `title` in the app,
  mock gallery and storybook: full inventory and replacement mapping, OS-level
  before/after captures with the native tooltip visible, no-reflow measurements
  at 1440/800/480, keyboard/disabled/truncated cases, and route verification
  with zero console errors, `/api/` writes or external requests.
- `realtime-session-replay.md` — export a running session with live arrival
  timing, then replay it at 1× in a local mock against the real SessionView:
  versioned capture bundle, fidelity checks, privacy and the first slice.
- `app-wireframe.md` — wireframe family with four SVGs: default skeleton main
  `app-wireframe.svg`, components-only main `app-wireframe-strict.svg`, skeleton
  branch `app-wireframe-branch.svg` and skeleton draft `app-wireframe-draft.svg`.
  Solid boxes are real React components, dashed `nx session`-style regions label
  repeated content, cramped boxes use initial badges (numbers only on an
  initials-and-color collision), and each state has its own component-only tree.
  Visual index: [`wireframes.html`](./wireframes.html).
- `session-status.md` - proposal for the on-disk/loaded/starting/ready/busy/error
  ladder, auto-spawn off with warm-on-first-keystroke, explicit turn vs process
  stops, and the loaded-state caveat. Includes measured resume/memory costs.
- `system-prompt.md` - whether to inject an app-level prompt: append vs replace,
  snapshot behavior, current gaps and a minimal recommendation.
- `first-party-tools.md` - how to give only app-spawned sessions extra MCP tools:
  launch config merging, HTTP vs stdio, tokens, permissions, candidate read-only
  tools and the first slice.
- `usage-limits.md` - account usage and credits: rate-limit events, credits
  signaling, current app gaps, and the chip + strip + block + retry proposal.
  Companion proto: `../brand/usage-limits.html`.
- `title-generation.md` - local session-title model bake-off: LFM2.5-350M
  default, Qwen3.5-0.8B multilingual step-up, Haiku 5.5 opt-in fallback, with
  prompt/runtime/cost notes.
- `draft-composer-parity.md` - historical first one-interface slice: shared
  draft/session composer, measurements, storybook/mock and open gaps. Superseded
  by the shared SessionView shell; see `notes/ONE-INTERFACE-NOTES.md`.
- `final-shell-parity.md` - final v08/v09 shell, composer, storybook/mock parity
  and verification.
- `slash-commands-and-mcp.html` — browser-readable discovery report.
- `slash-commands-and-mcp-discovery.md` — the full source notes behind it.
- `question-mode.md` — AskUserQuestion discovery: permission host, probe result
  and the path to a native question card.
- `effort-levels.md` — public evidence for the Claude effort levels.
- `minimap-2x-gap-hover.md` — hover-target fix in the 132px minimap study.
- `neutral-loaders-verification.md` — size, motion and reduced-motion checks.

## Add or update a report

1. Put the file in `reports/` (nested folders are allowed).
2. Add a metadata comment near the top:

   ```html
   <!-- report: {"title":"Short title","blurb":"One or two sentences.","tags":["topic","kind"]} -->
   ```

   Markdown and HTML both accept the same comment. Without it, the builder
   falls back to the HTML `<title>` or the first Markdown heading, and the first
   paragraph for the summary.
3. Regenerate the index:

   ```
   node reports/build-index.mjs
   ```

4. Verify it is current:

   ```
   node reports/check-index.mjs
   ```

The index is ordered by each report's **last commit date, most recently
committed first**; ties are broken by file name. A report that is untracked or
has uncommitted changes shows its file time, and the checker lists those files.
Commit the report, then rebuild; do not hand-sort the page.

## Conventions

- HTML reports should be standalone and work from `file://` with no network.
- Markdown is the source format for long research; link a browser-readable HTML
  version next to it when one exists.
- Do not write reports to `%TEMP%`. If a report is found there, move it here,
  preserve its timestamp, and add it to this list.
- `index.html` and this README are excluded from the report scan.
