# Draft composer parity plan

**Scope:** make the first-message `DraftView` composer functionally match the
live-session `Composer` for attachments, dictation and the shared model control,
without duplicating controls and without rewriting the composer shell.
**Status:** plan only. No app code changed, nothing committed, **$0 spent**.
**Snapshot:** the working tree already contains uncommitted dictation and model
work: `useDictation.ts`, `Composer.tsx`, `DictationControl.tsx`,
`ModelSelect.tsx`, `models.ts`, `SettingsModal.tsx`, `stt.ts`,
`electron/*`, `server/models-*` and `styles.css`. This plan assumes those slices
land first.

---

## 0. Verdict

- **20 functional differences** were found: **10 must unify now**, **6 are
  intentional create-time differences**, **4 are deferred**.
- The right fix is a **targeted extraction**, not a shared `ComposerCore`:
  - extract the attachment state machine into `useAttachmentTray`;
  - extract the tray JSX into `AttachmentTray`;
  - reuse the existing `DictationControl` + `useDictation`;
  - reuse the existing `ModelSelect` (`variant="draft"` already exists);
  - keep `DraftView`'s own header, settings dock, composer head and footer.
- Estimated change: **~200 LOC moved, ~65 LOC new presentational component,
  ~50 LOC in `DraftView`, ~10 LOC in `sessions.ts`**. No server changes.
- This gets essentially all user-visible parity. A full shared shell would buy
  little extra and would touch three in-flight files.

---

## 1. Difference matrix

Legend:
- **intentional** — create-time or lifecycle difference; keep it.
- **must unify** — a draft user would notice the missing/broken behavior.
- **defer** — real but not needed for this parity slice.

| # | Difference | `DraftView` today | Live `Composer` today | Class / action |
|---|---|---|---|---|
| 1 | Working directory field and required-before-send gate | full-width input; `canSend` requires cwd (`DraftView.tsx:39-40, 93-111`) | none; cwd already exists | **intentional** |
| 2 | Permission mode | select in the draft dock (`DraftView.tsx:130-147`) | none; fixed at spawn | **intentional** |
| 3 | Model / effort values are create parameters | sent in the create body (`sessions.ts:1341-1346`); raw model text input (`DraftView.tsx:148-161`) | effort is read/applied from the process (`SessionView.tsx:213-269`; server accepts only `effort` at `sessions-http.mjs:306-319`); no live model control | **intentional values**; the *control* is row 7 |
| 4 | First send creates the session | `submitDraft` creates, then sends, then promotes (`sessions.ts:1329-1405`) | send goes straight to an existing id (`sessions.ts:1029-1081`) | **intentional** |
| 5 | Queue / interrupt / stop turn / stop all | absent | `Composer.tsx:382-403`, queue path `sessions.ts:1041-1057` | **intentional** (session lifecycle) |
| 6 | Draft chrome, status copy, discard, error scope | badge / "New session" / cwd / discard / `start & send` (`DraftView.tsx:68-125, 237-243`); shows only store `error` (`:18, 235`) | session status, stop buttons, `loaded?.error` (`SessionView.tsx:375`; `Composer.tsx:506`) | **intentional** |
| 7 | Model control implementation | free-text `<input>` (`DraftView.tsx:148-161`) | Settings uses the catalog `ModelSelect` (`SettingsModal.tsx:145-152`); live composer has none | **must unify**: use `ModelSelect` in the draft. Do not add a live model control in this slice. |
| 8 | Attachment tray / chips / per-item errors | absent | `Composer.tsx:406-461`; styles `styles.css:2382-2529` | **must unify** |
| 9 | Attach button + hidden multi-file input | absent | `Composer.tsx:486-515` | **must unify** |
| 10 | Drag/drop, drag highlight, window navigation guard, folder error | absent | `Composer.tsx:288-300, 332-361`; `styles.css:2377-2380` | **must unify** |
| 11 | Paste files into the textarea | absent | `Composer.tsx:324-330`, helpers `:52-65` | **must unify** |
| 12 | Upload lifecycle: limits, dedupe, abort, delete, preview revoke | absent | `Composer.tsx:136-266`; `attachments.ts:7-12, 50-63, 89-126` | **must unify** |
| 13 | Send-disable rules and attachment count | only cwd + text + `starting` (`DraftView.tsx:40`) | also busy/sending/dictation/upload/error-blocked (`Composer.tsx:102-110`) + count (`:501-505`) | **must unify** (draft keeps its cwd gate) |
| 14 | First-send attachment ids | `submitDraft(text)` drops ids (`sessions.ts:1329, 1379-1381`; call at `DraftView.tsx:46`) | `send(id, text, ids)` and server resolution (`sessions.ts:158, 1060-1063`; `sessions-http.mjs:333-340`) | **must unify** |
| 15 | Dictation control / status / model panel | absent | `Composer.tsx:96-101, 482-484`; `DictationControl.tsx:38-236` | **must unify** |
| 16 | Dictation text state: `readOnly`, send disabled, Esc, Ctrl+Space | absent | `Composer.tsx:477-479`; `useDictation.ts:713-733, 767-768` | **must unify** |
| 17 | Shared textarea / head / footer shell | own shell (`DraftView.tsx:195-245`) | own shell (`Composer.tsx:363-532`) | **defer** |
| 18 | Effort / permission option lists and labels | local `PERMISSION_MODES` (`DraftView.tsx:5-9`), manual "CLI default" map (`:175-179`) | `sessions.ts:86-89`; `settings.ts:20-33`; live header labels differ (`SessionView.tsx:238-245`) | **defer** |
| 19 | Prompt whitespace and failure refocus | posts trimmed `prompt`; refocuses after failure (`sessions.ts:1331, 1379`; `DraftView.tsx:49-51`) | posts raw `text`; focuses only after success (`Composer.tsx:310-314`) | **defer** (minor behavior polish) |
| 20 | Abandoned uploads and post-create failure handoff | none; remote ids orphaned | none; same known gap (`README.md:328-334`) | **defer** (documented gap) |

**Count:** 20 rows = 10 must unify + 6 intentional + 4 deferred.

### 1.1 Line-level facts for each must-unify item

1. **Model control (row 7).** `DraftView` renders a plain input with
   `value={draft.model}` and a free-text `onChange`
   (`app/src/components/DraftView.tsx:148-161`). `ModelSelect` already supports
   the draft layout: `variant?: 'settings' | 'draft'`
   (`app/src/components/ModelSelect.tsx:14-15`) and maps `draft` to
   `draft-setting draft-setting-model` plus the draft label/note classes
   (`ModelSelect.tsx:117-125`). `models.ts` states the intent: the store is
   "shared by Settings now and DraftView later" (`app/src/models.ts:5-6`). The
   live CLI settings route only accepts `effort`
   (`app/server/sessions-http.mjs:306-319`), so there is no honest live model
   picker to share yet; this row is about the control, not about changing model
   mid-session.

2. **Attachment tray (row 8).** The entire tray is inline in `Composer`:
   conditional wrapper `attachments.length > 0 || attachmentError`
   (`Composer.tsx:406`), list/chips/thumb/meta/remove/spinner
   (`:409-452`), and the inline client-cap error (`:455-459`). It is styled by
   generic `.composer-attachments`, `.attachment-*` rules
   (`styles.css:2382-2529`), so a shared component drops into the draft without
   new CSS.

3. **Attach picker (row 9).** A hidden `<input type="file" multiple>`
   (`Composer.tsx:486-497`) is opened by the footer button
   (`Composer.tsx:508-515`). `event.currentTarget.value = ''` is what allows
   re-picking the same file (`:493-494`).

4. **Drag/drop (row 10).** `dragDepth` handles nested enter/leave
   (`Composer.tsx:89, 332-349`), `hasFiles` filters non-file drags (`:63-65`),
   the `is-dragging` class changes the border/background
   (`:365`; `styles.css:2377-2380`), and a window-level `dragover`/`drop`
   preventDefault stops the page navigating to a dropped file (`:288-300`).
   A dropped folder produces "folders are not supported"
   (`Composer.tsx:351-359`).

5. **Paste (row 11).** Only the textarea handles paste; it extracts file items
   from `clipboardData.items`, calls `preventDefault`, and adds them
   (`Composer.tsx:324-330`; `filesFromClipboard` `:52-61`). Text paste is
   untouched because the handler returns when there are no files (`:326-327`).

6. **Upload state machine (row 12).** Uploads start on add, not send
   (`Composer.tsx:251-252`). Per item: `uploading | ready | error` (`:29`),
   local `File`, dedupe key, preview URL (`:31-43`). `uploadOne` keeps one
   `AbortController` per local id (`:136-140`), deletes a remote file if the item
   was removed while uploading (`:142-145`), and applies the server's sanitized
   metadata on success (`:148-167`). Failures revoke the preview and set an
   error chip (`:168-188`). `addFiles` enforces 8 files and 40 MB total,
   dedupes by name+size+lastModified, and validates per-file limits
   (`:191-253`; constants `attachments.ts:7-10`). Remove aborts, revokes and
   `DELETE`s the remote copy (`:255-266`). Unmount revokes every preview and
   aborts every in-flight upload (`:278-286`).

7. **Send gating and count (row 13).** Live:
   `!busy && !sending && !dictation.busy && !uploading && !attachmentBlocked && text.trim().length > 0`
   (`Composer.tsx:102-110`), plus a `N files` footer marker
   (`:501-505`). Draft only checks cwd/text/starting
   (`DraftView.tsx:40`). The unified draft rule is the union, with cwd kept:
   `cwd && text.trim() && !starting && !dictation.busy && !tray.uploading && !tray.blocked`.

8. **Attachment ids on first send (row 14).** `send` already normalizes ids
   (`sessions.ts:517-520, 1029-1032`) and includes them in the POST only when
   non-empty (`:1060-1063`). `submitDraft` does not accept ids
   (`sessions.ts:178, 1329`) and posts text only (`:1379-1381`). The draft call
   site passes text only (`DraftView.tsx:46`). Server send already resolves ids
   before touching the process (`sessions-http.mjs:333-340`).

9. **Dictation control (row 15).** `Composer` calls
   `useDictation({ text, setText, textareaRef, disabled: busy || sending })`
   (`Composer.tsx:96-101`) and renders `<DictationControl>` after the textarea
   only when `dictation.supported` (`:482-484`). `DictationControl` was written
   for this reuse: its own comment says it can be reused by the draft composer
   later (`DictationControl.tsx:30-37`). It owns the mic hold, status row,
   first-use model panel and download progress (`:38-236`).

10. **Dictation text/keyboard state (row 16).** The live textarea sets
    `readOnly={dictation.readOnly}` (`Composer.tsx:478`) and send is disabled by
    `dictation.busy` (`:107`). `useDictation` installs a capture-phase window
    keydown: Esc cancels an active session and stops propagation
    (`useDictation.ts:713-718`); Ctrl+Space starts only when focus is in the
    textarea's `.composer` (`:720-733`). `DraftView`'s `<form>` already has
    `className="composer draft-composer"` (`DraftView.tsx:195`), so
    `textarea.closest('.composer')` matches the draft without a hook change.

---

## 2. Reuse strategy

### 2.1 Target shape

```
Composer.tsx ────────────────┐
                             ├── useAttachmentTray()  (new, src/)
DraftView.tsx ───────────────┘        │
                                      ├── uploads / abort / dedupe / limits
                                      ├── drag + paste + root guard
                                      └── readyIds / uploading / blocked

Composer.tsx ── AttachmentTray  (new, components/)  ← shared chip UI
DraftView.tsx ─┘

Composer.tsx ── DictationControl (exists) ── useDictation (exists)
DraftView.tsx ─┘

SettingsModal.tsx ── ModelSelect (exists)
DraftView.tsx ──────┘
```

Keep two shells. The visual chrome is already shared through the `.composer`
class family (`DraftView.tsx:195`; `.composer` / `.composer-input` rules
`styles.css:2097-2157`; draft overrides `styles.css:3701-3708`). A shell rewrite
would not change the pixels much.

### 2.2 `useAttachmentTray` (new `app/src/useAttachmentTray.ts`)

Move the state machine verbatim from `Composer.tsx:29-300`:

```ts
export type UploadStatus = 'uploading' | 'ready' | 'error'

export interface PendingAttachment {
  localId: string
  file: File
  dedupeKey: string
  name: string
  mime: string
  size: number
  kind: AttachmentKind
  status: UploadStatus
  remoteId?: string
  error?: string
  previewUrl?: string
}

export interface AttachmentTray {
  attachments: PendingAttachment[]
  attachmentError: string | null
  dragging: boolean
  uploading: boolean          // any item still uploading
  blocked: boolean            // any item not ready
  readyIds: string[]          // remote ids in tray order
  addFiles: (files: File[]) => Promise<void>
  remove: (localId: string) => void
  clear: () => void           // revoke + abort; remote files stay (send path)
  openPicker: () => void
  fileInputRef: RefObject<HTMLInputElement>
  rootRef: (node: HTMLElement | null) => void  // callback ref for the drag scope
  dropHandlers: {
    onDragEnter: (event: DragEvent<HTMLElement>) => void
    onDragOver: (event: DragEvent<HTMLElement>) => void
    onDragLeave: (event: DragEvent<HTMLElement>) => void
    onDrop: (event: DragEvent<HTMLElement>) => void
  }
  onPaste: (event: ClipboardEvent<HTMLTextAreaElement>) => void
}

export function useAttachmentTray(): AttachmentTray
```

Details that must survive the move:

- one `AbortController` per local id (`Composer.tsx:87, 137-140`);
- `removedRef` late-upload delete (`:88, 142-145`);
- `attachmentsRef` as the synchronous source of truth (`:86, 127-130`);
- preview revoke on remove, failure, clear and unmount (`:132-134, 175, 255-286`);
- remote `DELETE` on explicit remove (`:265`), but **not** in `clear()` on send
  (`:268-276`), because the turn still needs the files;
- client caps and the one-line `attachmentError` (`:191-253`);
- window-level drag guard scoped to `rootRef` (`:288-300`). Using a callback ref
  avoids `RefObject<HTMLElement>` vs `HTMLFormElement` variance problems when
  the draft binds it to a `<form>`.

`Composer` then keeps: text/sending state, `busy`, turn label, head buttons,
textarea value, error line, footer, send. It replaces the attachment block with
`<AttachmentTray {...} />`, the root `<section>` gets
`ref={tray.rootRef}` + `{...tray.dropHandlers}`, the textarea gets
`onPaste={tray.onPaste}`, and the hidden input/button use `tray.fileInputRef` /
`tray.openPicker`. `canSend` uses `tray.uploading` and `tray.blocked`.

### 2.3 `AttachmentTray` (new `app/src/components/AttachmentTray.tsx`)

Move the JSX at `Composer.tsx:406-461` into a component:

```tsx
interface AttachmentTrayProps {
  attachments: PendingAttachment[]
  error: string | null
  onRemove: (localId: string) => void
}
```

It returns `null` when both are empty and renders the existing
`.composer-attachments`, `.attachment-list`, chips, thumb, meta, remove button,
spinner and `.attachment-error` unchanged. No CSS changes needed.

### 2.4 Reuse `DictationControl`

In `DraftView`, call the hook **before** the early `if (!draft) return null`
(`DraftView.tsx:37`) so hook order stays stable:

```ts
const dictation = useDictation({
  text,
  setText,
  textareaRef,
  disabled: starting,
})
```

Then:

- textarea: `readOnly={dictation.readOnly}` (mirror `Composer.tsx:478`);
- after textarea: `{dictation.supported ? <DictationControl dictation={dictation} disabled={starting} /> : null}`
  (mirror `Composer.tsx:482-484`);
- `canSend` includes `!dictation.busy` (mirror `Composer.tsx:107`);
- no keyboard code is added: Esc and Ctrl+Space come from the hook, and
  Ctrl+Space already scopes to the draft form's `.composer` class
  (`DraftView.tsx:195`; `useDictation.ts:724-727`).

This is a ~10-line integration. No changes to `useDictation` or
`DictationControl` are expected.

### 2.5 Reuse `ModelSelect`

Replace the raw model input (`DraftView.tsx:148-161`) with:

```tsx
<ModelSelect
  label="model (optional)"
  value={draft.model}
  onChange={(model) => updateDraft({ model })}
  variant="draft"
  disabled={starting}
/>
```

`ModelSelect` already renders its own `draft-setting draft-setting-model`
wrapper (`ModelSelect.tsx:120-125`) and its `draft` label/note classes
(`:117-119`), so it slots into `.draft-settings` (`DraftView.tsx:129-193`).
It loads the catalog itself by default (`ModelSelect.tsx:97-99`), retries on
error (`:160-171`) and preserves a custom saved alias (`:101-110, 148-152`).
Selection stays create-time; the create body is unchanged
(`sessions.ts:1341-1346`).

### 2.6 What not to share, and the cost of a full `ComposerCore`

Do **not** extract the textarea/head/footer into one shared component in this
slice.

| Option | Work | Conflicts | Risk |
|---|---|---|---|
| Targeted hook + tray + existing controls | ~200 LOC moved, ~65 new, ~50 in draft, ~10 in store | `Composer.tsx` once; `DraftView.tsx` once | Low–medium; tray async races are the only subtle part |
| `PromptTextarea` only | ~30 LOC + `forwardRef` plumbing | `Composer.tsx` again | Low, but little value |
| Full `ComposerCore` | ~350–450 LOC rewrite of `Composer`, `DraftView`, `SessionView` props and shell CSS | all three composer files, plus in-flight `styles.css` | High: must model two different state machines (draft `starting` vs live `status`/`stopping`/`requesting`/queue), plus slots for head buttons, send label, placeholder, aria, error sources and clear-on-success |

A `ComposerCore` would need a mode prop with most of these differences:
`busy` source (`status === 'starting' || stopping` at `Composer.tsx:95` vs
local `starting` at `DraftView.tsx:24`), `canSend` extra cwd term
(`DraftView.tsx:40`), send button label (`Composer.tsx:529` vs
`DraftView.tsx:242`), head content (`Composer.tsx:373-404` vs
`DraftView.tsx:196-212`), error source (`SessionView.tsx:375` vs
`DraftView.tsx:18`), and success handling (clear + refocus at
`Composer.tsx:310-314` vs unmount on promotion at `sessions.ts:1383-1393`).
That is a rewrite disguised as a component, for almost no user-visible gain.
**Recommendation: keep two shells, share the three controls.**

---

## 3. Store / API changes

### 3.1 Exact signature

```ts
// app/src/sessions.ts:178 — before
submitDraft: (text: string) => Promise<boolean>

// after
submitDraft: (text: string, attachmentIds?: string[]) => Promise<boolean>
```

Implementation at `sessions.ts:1329`:

```ts
submitDraft: async (text, attachmentIds) => {
  const draft = get().draft
  const prompt = text.trim()
  const cwd = draft?.cwd.trim() ?? ''
  const ids = normalizeAttachmentIds(attachmentIds)   // sessions.ts:517-520
  if (!draft || !cwd || !prompt) return false
  ...
  const data = await postJson(
    `/${encodeURIComponent(meta.id)}/send`,
    ids.length ? { text: prompt, attachments: ids } : { text: prompt },
  )
```

Notes:

- `normalizeAttachmentIds` already exists (`sessions.ts:517-520`) and is the
  same guard `send` uses (`:1032`). No new validation code is needed.
- Keep posting `prompt` (trimmed) in this slice. The live composer posts raw
  `text` (`Composer.tsx:308` → `sessions.ts:1060-1063`); that whitespace
  difference is deferred (row 19) to avoid unrelated behavior churn.
- `send` itself needs **no signature change**; it already accepts ids
  (`sessions.ts:158, 1029-1032`).
- The server needs **no change**: `POST /api/sessions/:id/send` already accepts
  `{ text, attachments }` and resolves ids before attaching/spawning
  (`sessions-http.mjs:333-340`).
- `DraftView.tsx:46` becomes `await submitDraft(text, tray.readyIds)`, and on
  `ok` the view clears text + tray exactly like `Composer.tsx:310-313`. In
  practice the draft unmounts on success, but clearing first is harmless and
  keeps the contract symmetrical.

### 3.2 Upload before create

Attachments are uploaded when added, before any session exists:

- `UPLOAD_URL = '/api/sessions/attachments'` (`attachments.ts:12`) is
  session-independent; upload/delete are handled before session-id parsing
  (`ATTACHMENTS-IMPLEMENTATION.md:44-57`).
- `uploadAttachment` POSTs raw bytes and returns `{ id, name, mime, size, kind }`
  (`attachments.ts:89-116`).
- The create body is unchanged (`sessions.ts:1341-1346`); it does not need the
  ids.
- The send body carries the ids only after create returns the new session id
  (`sessions.ts:1379-1381`).

Because both calls share one server run and one attachment store, the ids
remain valid across create. A server restart between upload and create/send
invalidates them (same as for the live composer); the send returns `400` and the
session-promotion path applies.

### 3.3 Failed create keeps the tray

The create `catch` returns `false` before any draft/session state is cleared
(`sessions.ts:1350-1353`). `DraftView` stays mounted, so the local hook keeps
text, tray, preview URLs and completed remote ids. The user can retry or remove
chips. No cleanup is needed on this path.

The difficult path is **create succeeds, send fails** (`sessions.ts:1395-1403`):
the store promotes the real session and drops `draft`, so `DraftView` unmounts
and the local tray is lost even though the uploaded files still exist. Text is
already lost in this path today (documented at `README.md:178-180`); attachments
make it more visible. Recommendation for this slice: accept it, show the
server error in the promoted session, and document it as a known gap. A
store-level handoff (draft text + ids surviving promotion) is a separate change
and would still lose `File` objects/preview URLs unless the whole tray moved
into the store.

### 3.4 Queue-none behavior

The draft must keep posting `/send` directly. Do **not** route the first prompt
through `send()` after create: `send` enqueues when `busySession(state)` is true
(`sessions.ts:1041-1057`), which would turn the first prompt into a queued item
if the freshly created process is already `starting`/`working`, and would add a
second code path for the first send. `submitDraft`'s direct POST preserves
"first send creates and starts" semantics. The queue, interrupt and stop
controls remain live-session-only (row 5).

---

## 4. Edge cases

| Scenario | Expected behavior | Mechanism / note |
|---|---|---|
| Upload still in flight, user presses Enter | Send stays disabled; no create POST | `tray.uploading` in `canSend` (mirror `Composer.tsx:108`); tray spinner `Composer.tsx:448-450` |
| One attachment failed | Send stays disabled; chip shows the error and can be removed | `tray.blocked` + `.attachment-chip.is-error` (`Composer.tsx:103, 417-419, 447`); remove unblocks |
| Client cap hit (9th file, oversize, empty) | One inline error, valid additions still upload | `addFiles` problems path (`Composer.tsx:208-222, 242-248`) |
| Dictation loading/listening/finalizing | Textarea read-only, send disabled, Enter cannot submit | `dictation.readOnly` (`Composer.tsx:478`), `!dictation.busy` in `canSend` (`:107`), `disabled: starting` passed to hook |
| Dictation while create is starting | Mic cannot start; textarea disabled | `useDictation` ignores `start` when `disabled` (`useDictation.ts:389`); draft `disabled: starting` |
| Esc during dictation | Cancels and restores the pre-dictation text; does not discard the draft | Hook's capture listener (`useDictation.ts:713-718`) runs before App's Ctrl-HUD Esc (`App.tsx:187-193`) |
| Esc with no dictation | No draft action | Hook returns when idle (`useDictation.ts:714`) |
| Browser mode (no `window.skeinStt`) | No mic button, no dictation row, no error | `useDictation` detects no bridge (`useDictation.ts:658-662`); render is gated on `dictation.supported` (`Composer.tsx:482`) |
| Create fails | Draft, text, tray, cwd and settings remain; error shown | Early `return false` (`sessions.ts:1350-1353`); draft stays rendered (`App.tsx:407-408`) |
| Create succeeds, send fails | Session is promoted; draft and tray disappear; error shows in the new composer | `sessions.ts:1395-1403`; accepted known gap (row 20) |
| Navigation away / discard while uploading | Uploads abort, previews revoke, remote completed files are not deleted | Hook unmount cleanup (mirror `Composer.tsx:278-286`); `clear()` does not DELETE (`:268-276`); server temp cleanup at transport exit (`README.md:324-334`) |
| Drag/drop files | Uploaded and chipped; composer highlights | Shared `dropHandlers` (mirror `Composer.tsx:332-361`); `.composer.is-dragging` (`styles.css:2377-2380`) |
| Drop a folder | "folders are not supported; drop files instead" | `onDrop` with zero files (`Composer.tsx:355-359`) |
| Paste files | Consumed by the textarea, uploaded; text paste unaffected | `onPaste` (`Composer.tsx:324-330`) |
| Send double-click / Enter repeat | Exactly one create + one send | Synchronous `busyRef` guard (`DraftView.tsx:25, 43-45`) plus `starting` in `canSend` (`:40`) |
| Queue disabled | No queue UI or queue semantics in drafts | Direct POST in `submitDraft`; the live queue path is untouched (`sessions.ts:1041-1057`) |
| Attachment >4 MB decoded inline cap | Upload succeeds, send fails after create; error surfaces in the promoted session | Server cap before base64 (`README.md:302-308`); same behavior as live composer |
| Server restarts between upload and send | Send fails with unknown attachment; session is promoted | Ids are per-run (`README.md:324-334`); no client retry of the paid/created session |

---

## 5. Implementation order

Start **after** the dictation and model slices have landed and the tree builds.
The steps below are ordered to keep each conflict window small.

| Step | Work | Files | Owner | Conflict / gate |
|---|---|---|---|---|
| 0 | Land/rebase the in-flight dictation + model slices; run `npm run build` and the existing attachment/dictation checks to get a clean baseline | tree-wide | dictation + model slices | **Gate:** do not start step 1 while `Composer.tsx` still has uncommitted dictation edits |
| 1 | Extract `useAttachmentTray` + `AttachmentTray` from `Composer`; no behavior change; Composer consumes them | `app/src/useAttachmentTray.ts` (new), `app/src/components/AttachmentTray.tsx` (new), `app/src/components/Composer.tsx` | parity slice | **Conflicts with `Composer.tsx`** (dictation slice). Build, then re-run the attachment browser harness if still present (`README.md:875`); otherwise repeat its picker/drop/paste/remove checks manually |
| 2 | Change `submitDraft` signature and conditional send body | `app/src/sessions.ts` | parity slice | Low conflict; no in-flight slice owns this file |
| 3 | Single-pass `DraftView` integration: tray, attach picker, drag/paste, dictation, `ModelSelect`, `canSend`, `submitDraft(text, ids)`, `readOnly` | `app/src/components/DraftView.tsx` | parity slice | **Conflicts with `DraftView.tsx`** (model slice). Do this only after the model slice has replaced the raw input; otherwise two edits race on lines 148-161 |
| 4 | Only if spacing needs it: draft tray/status spacing; update docs | `app/src/styles.css` (small), `app/README.md` | parity slice | **Possible conflict with `styles.css`** (model/dictation slices). Prefer zero CSS changes; the shared classes already fit |
| 5 | Verification: build, browser attachment suite, draft QA, Electron dictation test, narrow-width check | none | parity slice | No app edits; **$0** |

**`SessionView.tsx` does not need to change.** It already passes
`(text, attachmentIds) => send(session.id, text, attachmentIds)`
(`SessionView.tsx:376-378`), and `Composer` already forwards ids
(`Composer.tsx:304-308`). Keep it out of the diff to reduce conflict surface.

**`Composer.tsx` is the only unavoidable in-flight conflict.** Step 1 must
follow the dictation slice because the same file is being edited. If the model
slice also touches `Composer` for a live picker, resolve that first; this plan
does not add one.

---

## 6. Complexity verdict

**Moderate targeted extraction — not a composer rewrite.**

- The attachment state machine is self-contained in `Composer.tsx:29-300` and
  already uses generic classes. Moving it is mechanical, with one subtle area:
  abort/removed/late-upload races and preview revocation.
- Dictation is a ~10-line integration because `useDictation` and
  `DictationControl` were explicitly designed for reuse, and the draft's form
  already carries the `.composer` class.
- `ModelSelect` already has a `draft` variant.
- The remaining differences (cwd, permission, model/effort values, first-send
  lifecycle, queue/stop) are genuinely create-time or live-only.

A full shared shell is **not** the honest requirement here. It would be a
350–450 LOC rewrite across `Composer`, `DraftView` and `SessionView`, with a
mode prop covering two state machines, and would put the new dictation/model
work at risk for roughly the last 5% of polish (shared footer markup). The
targeted plan gets the functional parity the user asked for: attachments and
STT work in drafts, the model control is the real catalog dropdown, and the
surrounding controls are the same components.

**Biggest implementation risk:** regressing the live composer's attachment
state machine during extraction (abort/late-upload/DELETE/preview races at
`Composer.tsx:136-266`). Mitigation: move code without rewriting it, then
re-run the attachment harness from `README.md:875` if it is still on disk, plus
a manual remove-during-upload check, before touching `DraftView`.

**Biggest unavoidable UX gap:** create-success/send-failure drops the draft and
therefore the tray (`sessions.ts:1395-1403`), while the uploaded files remain on
the server until exit. This is pre-existing text-loss behavior made more visible
by attachments; fix it in a later handoff slice, not here.

---

## 7. Acceptance checks for the implementation slice

No app files are changed by this plan, so no build was run now. When the slice
is implemented:

1. `npm run build` passes (`tsc --noEmit && vite build`).
2. Draft composer:
   - attach button, drag/drop and paste all upload and show chips;
   - upload spinner blocks send; an error chip blocks send until removed;
   - removing an uploading chip aborts and removes the remote file (network
     shows `DELETE`);
   - first send POST body contains `attachments: [ids]` in tray order;
   - create failure keeps text, cwd, settings and tray;
   - no console errors at 800 px and no horizontal overflow.
3. Dictation (Electron):
   - mic row appears in the draft; hold/release inserts at the caret;
   - Esc restores the pre-dictation text;
   - send is disabled while listening/finalizing;
   - browser build shows no mic row.
4. Live composer regression:
   - the attachment harness (37 checks) and queue harness (52 checks) still pass
     if their temp scripts are present; otherwise repeat the equivalent manual
     checks;
   - draft QA and the dictation Electron checks still pass;
   - no duplicate attachment state remains in `Composer.tsx`.
5. `SessionView.tsx` has no diff.

---

## 8. Spend and tree state

- **Spend: $0.** No model calls, no paid APIs, no builds required for this
  plan.
- **Code changes: none.** This file is the only addition.
- **Tree: uncommitted.** Do not commit this plan or any app file without the
  user's instruction.
