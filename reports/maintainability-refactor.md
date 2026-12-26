<!-- report: {"title":"Maintainability refactor: waves 0 to 5","blurb":"What the refactor changed wave by wave, the per-slice commits, and Appendix B of the plan measured again at 3d6cac2 and today, with the command next to every number. Wave 4 checks are enforced by npm run check.","tags":["maintainability","refactor","tooling","report"]} -->
# Maintainability refactor: waves 0 to 5

Date: 2026-12-18. Branch `claude/maintainability-refactor-orchestrate-23bfe3`, based on `d2d25dc`
(wave 4 enforcement) with this report on top. Plan: `MAINTAINABILITY-PLAN.md`. Analysed commit:
`3d6cac2`.

## What changed, wave by wave

- **Wave 0 (guardrails and studies).** `npm run check` was added (`adcc97c`). A disk session
  fixture and fixture server with a CLI stub (`f53f1a6`). A visual baseline capture and pixel
  diff (`4df5f16`). A session's process starts on its first message, not when it is opened
  (`ecf8d54`). Rules and notes moved into `AGENTS.md` and `notes/` (`07502d6`). Study pages for
  gates G1 to G3 (`20e33e5`, `2525251`, `036de6c`).
- **Wave 0b (enabling splits).** `styles.css` was split and every stylesheet loads through
  `styles/index.css` (`d9f934e`). The storybook stories were split by lane (`c1ec26f`).
- **Wave 1 (shared primitives and contract).** Unit tests for TypeScript modules and parallel UI
  tests (`b1937ae`). The status module (`d10aa4e`). Design tokens (`4d47219`). The server
  contract (`39526dc`). Overlay, disclosure and icon primitives, and follow and picker hooks
  (`a78a128`, `64933dc`, `9ddab76`). Home, opening and offline states (`8aa0ac5`). Shared mock
  harness and scenarios on real components (`1616e94`, `7830904`). Replay as a gallery scenario
  (`633d4ae`).
- **Wave 2 (adopt, lane by lane).** Server helpers (`ef85821`). The sessions and model split
  (`fff14f1`). The mock gallery adopted the shared primitives lane by lane: overlays, controls,
  rails, transcript, minimap, composer, header, one context ring, queue and offline screen
  (`f06e794` to `d4ce8f3`). Storybook foundations on the app's own code (`c90fb96`).
- **Wave 2b (fixes decided at the gate after wave 2).** The lasting attachment store, the fixed
  electron port, model and permission mode per session, and remembered model and effort
  (`508acfb`, `5568b35`, `3f7cb32`, `3c9e177`). Transcript, crew, queue and draft fixes
  (`efcf875`, `ec349d5`, `640ba09`, `22c08d1`, `f01d154`, `af99b18`).
- **Wave 3 (CSS consolidation).** The failed-row edit fix (`4224016`). CSS order by lane
  (`5c88a3a`). Shell, composer, transcript and minimap, and overlay and control stylesheets
  (`8231edc`, `493baed`, `6fe5bb8`, `a03da5b`). Approved token values and shapes (`c2efaec`,
  `661411d`, `88b94a1`). Stylesheet follow-up (`f779902`).
- **Wave 4 (sweep and enforcement).** Dead code sweep (`b14113a`). Checks enforced (`d2d25dc`).
  This docs pass (W4.3).
- **Wave 4 fixes (W4.4).** The nine production rule breaks are fixed (`d6b14a7`, decision 81);
  the seven in stories and mocks stay in `TODO.md`. The storybook frame's `title` is an
  approved exception (`4be8c3a`). Escape while dictating closes the open popover or dialog
  first (decision 82, `556b4be`).
- **Wave 5 (after wave 4).** The per-session attachment folders were done inside wave 2b
  (decisions 60 and 67). A first prompt of files and no text names the session after its
  files, with the title kept in the session's folder (`9a563cb`, W5.2). The hand-back band
  in the minimap, with a hover card and a legend row, in both panes (`b2b8b25`, W5.3); the
  running and launched edges stay as they are (decision 84). A prompt of files and
  no text can be sent, held and queued everywhere (decision 83, W5.2b). Decisions 83 and 84
  are recorded in `8fcb668`.

Per-slice commits, all 86 since the plan's base commit:

    git log --format="%h %s" 849e45e..HEAD

## Appendix B: before and after

"3d6cac2 (appendix)" is the value printed in the plan. "3d6cac2 (re-measured)" is the same
command run on `git archive 3d6cac2 app`, extracted to a scratch folder. "Today" is the same
command on the working tree. Where the appendix's method is not recorded, the re-measured value
shows the difference.

| Measure | 3d6cac2 (appendix) | 3d6cac2 (re-measured) | Today | Command |
|---|---|---|---|---|
| Code files over 400 lines (`app/src`, `app/server`, `app/electron`) | 32 | 24 + 6 + 2 = 32 | 4 + 5 + 2 = 11 | `find <dir> -type f \( -name '*.ts' -o -name '*.tsx' -o -name '*.js' -o -name '*.mjs' -o -name '*.cjs' \) -exec wc -l {} + \| awk '$1>400 && $2!="total"{n++} END{print n+0}'` per dir |
| Code and stylesheet files over 400 lines | 41 | 33 + 6 + 2 = 41 | 8 + 5 + 2 = 15 | same, with `-name '*.css'` added |
| `SessionView.tsx` | 1,411 lines | 1,411 | 133 (`components/SessionView.tsx`); its code moved to `components/shell/` (26 files, 1,835 lines of `.ts`/`.tsx`) | `wc -l`; `find <dir> -name '*.ts' -o -name '*.tsx' \| xargs cat \| wc -l` |
| `Composer.tsx` | 1,130 lines | 1,130 | 171 (`components/Composer.tsx`); moved to `components/composer/` (25 files, 2,090 lines) | same |
| `Transcript.tsx` | 1,738 lines | 1,738 | 105 (`components/Transcript.tsx`); moved to `components/transcript/` (23 files, 2,061 lines) | same |
| `SessionMinimap.tsx` | 2,173 lines | 2,173 | 203 (`components/SessionMinimap.tsx`); moved to `components/minimap/` (23 files, 2,149 lines) | same |
| `sessions.ts` | 2,876 lines | 2,876 | gone; `src/sessions/` holds 32 files, 4,523 lines; `store.ts` is 96 lines | `wc -l app/src/sessions/store.ts`; `find app/src/sessions -name '*.ts' -o -name '*.tsx' \| xargs cat \| wc -l` |
| `model.ts` | 1,627 lines | 1,627 | gone; `src/model/` holds 12 files, 1,741 lines | same as above on `app/src/model` |
| Store factory (`sessions.ts`, anonymous function) | 861 lines | 861 | no function over 100 lines in `src/sessions/`; largest there is `queueRunActions`, 79 lines | `node` TypeScript AST span scan (below) |
| `buildModel` | 632 lines | 632 | 25 lines (`model/build.ts:143`) | same AST scan |
| Largest function in the four components | `SessionView` 980, `Composer` 950, `SessionMinimap` 765 | same | `SessionView` 105, `Composer` 48, `SessionMinimap` 143, `Transcript` 56 | same AST scan |
| `styles.css` | 4,389 lines | 4,389 | gone; `src/styles/` holds 24 `.css` files (3,557 lines, largest `session-rail.css` at 345) plus 10 lane lists in `src/styles/lanes/` | `wc -l`; `find app/src/styles -name '*.css' -exec wc -l {} +` |
| Stylesheet of the storybook | not in appendix | not in appendix | `app/src/storybook/storybook.css`, 3,214 lines (largest in `app/src`) | `wc -l app/src/storybook/storybook.css` |
| `stories.tsx` | 6,165 lines | 6,165 | gone; `app/src/storybook/stories/` holds 50 files, 9,566 lines | `wc -l`; `cat app/src/storybook/stories/*.ts* \| wc -l` |
| Stories (`grep -cE '^    level:'`) | 45 | 45 | 61 | `grep -cE '^    level:' <file>`, summed over the files |
| Storybook coverage rows | 40 (grep of `file:`; 41 by the audit's `status:` count) | 40 (grep of `file:`) | 192 rows, 182 component files, 4 without a row | `node app/scripts/check-coverage.mjs` (prints its own row count) |
| Raw colours outside token definitions | 826 occurrences, 470 distinct | 1,217 occurrences, 508 distinct (`.css`, `.ts`, `.tsx`; no token file existed) | 990 occurrences, 446 distinct (`tokens.css` excluded) | `grep -rhoiE '#[0-9a-f]{3,8}\b\|rgba?\(\|hsla?\(' app/src --include='*.css' --include='*.ts' --include='*.tsx' [--exclude=tokens.css] \| wc -l`, and the same piped through `tr A-Z a-z \| sort -u \| wc -l` for distinct |
| Font sizes (distinct values) | 16 | 32 | 29 | `grep -rhoE 'font-size:\s*[^;]+;' app/src --include='*.css' --include='*.ts' --include='*.tsx' \| tr -d ' ' \| sort -u \| wc -l` |
| Border radii (distinct) | 13 | 13 | 22 | same with `border-radius:` |
| z-index values (distinct) | 17 | 19 | 19 | same with `z-index:` |
| Breakpoints (distinct `max-width`/`min-width` px in `@media`) | 10 | 15 | 13 | `grep -rhoE '@media[^{]*\(\s*(max\|min)-width:\s*[0-9.]+px' ... \| grep -oE '[0-9.]+px' \| sort -u \| wc -l` |
| Session-status and task-status word tables (`Record<SessionStatus` or `Record<TaskStatus`, files) | 5 | 8 | 1 (`src/status.ts`) | `grep -rlE 'Record<(SessionStatus\|TaskStatus)' app/src --include='*.ts' --include='*.tsx' \| wc -l` |
| Pulse keyframes for status dots | 5 | 8 (names matching `pulse`) | 6 | `grep -rhoE '@keyframes [a-zA-Z0-9_-]*pulse[a-zA-Z0-9_-]*' app/src --include='*.css' \| sort -u \| wc -l` |
| Unit tests | 25 pass, one file fails to load | not re-measured (the archive has no `node_modules`) | 465 pass, 0 fail | `npm run check`, unit step (`node --test`) |
| Mock scenarios in hand-copied shells | 11 of 16 (audit) | not measured | not measured | no command counts this; the audit's judgement is not reproduced |

Largest function scan (TypeScript AST, run with the repo's own `typescript` package; the script
lives in the scratch folder, not in the repo):

    node <scratch>/fnspan.cjs app/node_modules/typescript/lib/typescript.js <min-lines> <files...>

It prints each function, method or arrow with its line span. Across `app/src` the largest
function is `useDictation` (420 lines, `app/src/useDictation.ts:289`), then
`MockQueuePlayground` (298). Functions of 150 lines or more: 45 in the whole of `3d6cac2`'s
`app/src`, 13 in today's `app/src` (stories included in both counts).

Measured by `npm run check` today: typecheck, eslint and maintainability rules, unit tests (465
pass, 0 fail), server typecheck ceiling, css ratchet, selectors in two stylesheets (27 selectors
still defined in two files, baselined), storybook coverage (4 files without a row, baselined),
duplication (1.34 percent, at its threshold) and size ratchet. All nine PASS.

Not measured by a command: the mock scenario count in hand-copied shells, and the appendix's
colour, font, radius, z-index and breakpoint methods, which are not recorded. The re-measured
values above use the commands shown; they differ from the appendix, so the two columns are not
the same method.

## Acceptance

- `node reports/build-index.mjs` wrote `reports/index.html` (19 reports). `node reports/check-index.mjs`
  printed `OK 19 reports: index is current.` and exit 0. It also notes that this report is
  untracked and uses its file time until it is committed; rebuild the index after the commit.
- `node brand/check-index.mjs`: `OK 52 prototypes: manifest matches brand/*.html.`, exit 0.
- `npm run check`: `npm run check passed` (exit 0). Steps: typecheck (client), eslint and
  maintainability rules, unit tests (465 pass, 0 fail), server typecheck ceiling, css ratchet,
  selectors in two stylesheets, storybook coverage, duplication, size ratchet: all PASS.
- Paths named in the changed docs: every path resolves, except the named exceptions in the
  report's hand-off section.

## Hand-offs and exceptions

- `app/src/styles/index.css` (owner `app:`), lines 3 to 4: the comment says
  "overlays (buttons.css last)". The import order is: `components/buttons.css` is imported by
  `lanes/overlays.css` (first part); `lanes/overlays-last.css` imports
  `components/split-button.css` last. Change the comment to match the imports.
- The brief for this slice said `buttons.css` loads last through `lanes/overlays-last.css`. The
  source says otherwise; the docs follow the source.
- `reports/draft-composer-parity.md` (lines 57, 63) and `reports/app-wireframe*.md` and `.svg`
  name `composer-icons.tsx` and `StatusBadge`/`StatusDot` as in use. These are dated reports and
  were not edited.
- `notes/UI-V08-NOTES.md`, `notes/EFFORT-IMPLEMENTATION.md` and older notes name files that were
  split or removed (`app/src/sessions.ts`, `app/src/model.ts`, `app/src/styles.css`,
  `app/src/storybook/stories.tsx`, `DraftView.tsx`, `ContextRing.tsx`, and others). Only the
  removed-name corrections and the stylesheet-order mentions were edited, as the brief asked.
- `app/README.md` names probe scripts that lived in `%TEMP%` folders during QA and were never in
  the repo (`palette-qa.cjs`, `hotkey-qa.cjs`, `draft-qa.cjs`, `browser-test.mjs`, and others).
  They are kept as history and noted as outside the repo. `NewSessionPanel.tsx` and
  `SessionFooter.tsx` are named as removed. `src/store.ts`, `src/live.ts`,
  `src/components/LivePanel.tsx` and `src/components/Transport.tsx` are named as removed in
  `633d4ae`.
- Lint warnings for `pathExists`, `spawn` and `samePath` (listed in TODO) were confirmed by grep
  (each name appears only at its definition or import), not by running eslint.
- The main-tree pre-commit hook is not exercised here: `core.hooksPath` points at the main
  checkout, which this slice does not touch.

## Not verified

- The main-entry glob order was checked only on the production build. The build bundles the
  `components/ui` stylesheets (`.ui-status-dot` at byte 9378) before the index's rules (`.btn` at
  79020). Dev order was not checked.
- No screenshots were taken: this slice changes documentation only.
- The appendix's colour, font, radius, z-index and breakpoint numbers could not be reproduced by
  the appendix's own method, which is not recorded. The re-measured values are shown above.
