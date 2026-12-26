# Context-window harvest for replay

Status: implemented, verified at $0, uncommitted.

## Why

A live `result` event reports `modelUsage[model].contextWindow`, but the JSONL
written to disk keeps only token/cost counters. On replay the ring could show
`144k` used but had no denominator, so it stayed track-only. This feature
persists the denominator when a live result passes through, keyed by the exact
CLI build and model id, and stamps it back onto the synthesized replay result.

## Files

- `app/server/context-windows.mjs` (new) — cache read/merge/write, harvest,
  lookup, caps, path override.
- `app/server/live-session.mjs` — `pushEvent()` calls
  `harvestResultContextWindows(event)` for every `result`. Fire-and-forget.
- `app/server/models-catalog.mjs` — exports the existing memoized
  `readCliVersion()` as `readCliVersion`.
- `app/server/session-loader.mjs` — `lastMainAssistantModel()` +
  `contextWindowForModel()` stamp on the synthesized result.
- No client changes. `app/src/model.ts`, `app/src/components/ContextRing.tsx`,
  `app/src/format.ts`, `app/src/types.ts` are untouched, and there are no
  context-window references in the `app/src` diff. The modified `app/src` files
  in the tree belong to the minimap / draft-composer work.

## Cache

Default path (same temp dir as the model catalog):

```
%TEMP%\skein-model-catalog\context-windows.json
```

Override for tests: `SKEIN_CONTEXT_WINDOWS_FILE`, or `options.cacheFile`.
Shape:

```json
{
  "2.1.327 (Claude Code)": {
    "claude-fable-5-2": 1000000
  }
}
```

- Key is the first line of `claude --version` (trimmed, exact) plus the model id
  from `modelUsage`, which is also the id in the assistant message's
  `message.model`. No alias or `[1m]` suffix is stripped or guessed.
- Only positive **integer** windows up to 100,000,000 are stored.
- Caps: 64 KiB file, 16 versions, 64 models per version. Oldest entries are
  dropped first. A file over 64 KiB is ignored on read.
- Writes are serialized within the process and use temp-file + rename, so two
  concurrent result events cannot clobber each other. Across *processes* the
  last writer wins (see Limitations).
- Every read/merge/write is bounded and swallowed. Malformed JSON, an empty
  file, a read-only file, or an unwritable path never reaches the live stream
  or replay.

## Replay behavior

`loadSession()` scans the main JSONL backwards for the last assistant message
that is not a child/sidechain row, not `<synthetic>`, not an API error message,
and not `madeBy` anything other than `model`. It looks that exact model up in
the cache for the CLI version currently installed (same source as the harvest)
and adds only:

```json
"modelUsage": { "<model>": { "contextWindow": <n> } }
```

No tokens are fabricated. Unknown model, unknown version, corrupt cache, or a
missing cache leaves the result without `modelUsage`, and the client renders the
track-only ring (`used` only, no arc).

## Verification

All checks were local and model-free. Spend: **$0**; no prompt was sent and no
`/context` probe was run.

### Static

- `node --check` passes on `context-windows.mjs`, `live-session.mjs`,
  `models-catalog.mjs`, `session-loader.mjs`.
- `cd app && npm run build` passes (`tsc --noEmit` + Vite, 82 modules).

### Temp harness

`%TEMP%\skein-cw-verify\verify.mjs` — **26 checks pass**. It uses only explicit
temp cache paths; it does not read or write the app's real cache. Coverage:

- create / merge / idempotent record; `modelUsage` shape; invalid
  (`0`, string, fractional, `Infinity`) values dropped.
- 24 concurrent `recordContextWindows` calls all land (serialized merge).
- 80 models into one version → 64 newest kept, file under 64 KiB.
- malformed JSON, empty file, oversize file, cache path that is a directory,
  and a Windows read-only file: no throw; writes fail cleanly. On this Windows
  host `fs.chmod(0o444)` + rename returned `false` and preserved the old value.
- an explicitly malformed `cliVersion` is refused instead of falling back to a
  `claude --version` probe.
- `harvestResultContextWindows` is fire-and-forget: returns `undefined`, stores
  the event-independent cache entry afterwards, and never throws on bad input
  or a bad path.
- a real `LiveSession.pushEvent({ type: 'result', ... })` writes the cache
  (key `v22.17.0` because the harness uses `node.exe` as the fake CLI);
  `pushEvent` returns in ~12-15 ms cold, including the event push. Deleting
  `SKEIN_CONTEXT_WINDOWS_FILE` while the version probe is in flight does not
  redirect the write — the destination is captured synchronously.
- a second Node process reads the same cache and resolves the window.
- loader: skips sidechain, synthetic, advisor and API-error assistants; stamps
  only the last main-thread model; unknown model/version/corrupt cache/no
  assistant → no `modelUsage`; a `v-old` entry for the same model does not
  apply.
- the real client reducer (Vite-bundled `app/src/model.ts`) over the loaded
  events gives `context.used = 44000`, `context.window = 1000000`,
  `percent = 4.4` (`44k of 1000k`), and `window = null` / track-only for the
  unknown-version case.

### Real standalone app

Server restarted after the final edit (module cache cleared), then observed at
`http://127.0.0.1:4173/` with headless Chrome via Playwright.

Known model (`?session=f0e1d2c3-0000-4000-8000-000000000005`):

- API result `modelUsage`:
  `{"claude-fable-5-2":{"contextWindow":1000000}}`
- `aria-label` exactly:
  `Context: 144k of 1000k tokens used (14.4%), as of the last request.`
- `.context-ring is-normal`, one `.context-ring-progress` circle,
  `stroke-dashoffset="58.62"` (circumference ≈ 68.49), so the arc
  is present.

Unknown model (`?session=f0e1d2c3-0000-4000-8000-000000000006`,
`claude-opus-5-5`):

- API result has no `modelUsage`.
- `aria-label`: `Context: 320k tokens used; context window unknown, as of the
  last request.`
- `.context-ring is-unknown`, zero progress circles: track-only.

The real cache contained exactly the manual test entry
(`2.1.327 (Claude Code)` → `claude-fable-5-2` → `1000000`) before and after
these loads, so it survived a server restart and was not overwritten by replay.

Note: the observed used value is **144k**, not the 44k figure from the earlier
report. The last main-thread assistant in session `…000000000005` has
10 input + 590 cache-creation + 143,400 cache-read tokens = 144,000 → `144k`.
`44k` is the harness fixture. The `1000k` window is the manual cache entry, not
a harvested live value.

## Limitations / notes

- **No real live harvest was observed in the standalone app.** After the final
  restart there was no live `result` event (opening sessions only resumed an
  idle Claude process; it produced no result. Since W0.7 opening resumes
  nothing). The harvest path is verified at
  unit level and through the real `LiveSession.pushEvent` method, but the
  end-to-end "real result → cache" step still needs one live turn in normal use.
  The manual cache entry was used for the UI proof.
- The cache is keyed by the **currently installed** `claude --version`
  (`2.1.327 (Claude Code)` on this host), not by the `version` field in the
  JSONL (this session file says `2.1.330`). That matches the harvest source: a
  window is filed under whichever build produced the live result. Consequence:
  after a CLI upgrade, a value harvested by the old build will not apply until a
  result is harvested under the new build; unknown stays track-only. This is the
  version isolation the design asks for.
- Cross-process writes are atomic per file but not locked: two app instances
  harvesting at the same moment can drop one side's just-added model entry
  (last read-modify-write wins). In-process writes are serialized, which is the
  normal single-server case.
- Replay resolves `claudeBin` from `CLAUDE_BIN` / `claude.exe`; `loadSession()`
  is not handed the registry's private `claudeBin`. Current callers use the
  same env/default, so the version key matches. A host that constructs
  `SessionRegistry({ claudeBin })` with a non-env path would harvest under that
  path but replay-probe the default, miss the key, and stay track-only.
- The loader performs one memoized `claude --version` probe per minute (at most)
  when the cache is non-empty; the cache read comes first, so an empty cache
  spawns nothing.
- Unrelated transient console noise: loading a second session in the same page
  produced `POST /api/sessions/<id>/attach` → 400 in one Playwright run. It is
  the existing attach flow, not the context ring, and did not reproduce on
  reload or change the cache.

## Restart note

The standalone server caches ES modules, so it was stopped and relaunched after
the final server edit. It is running on `127.0.0.1:4173`; restart with:

```
cd app && node server/standalone.mjs
```

Nothing was committed.
