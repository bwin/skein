# User rule on the right

Status: implemented, uncommitted. Production-only; the mock gallery is owned by
another slice.

## What changed

The user turn's rule used to live on `.text-body`, so it stopped where the text
stopped and never ran past an attachment strip. It now belongs to a wrapper that
contains both the text body and the strip.

`app/src/components/Transcript.tsx`

- `TextEntryView` builds the body (`.text-body` + optional `AttachmentStrip` /
  `.transcript-attachments`) once and, when `entry.role === 'user'`, renders it
  inside `<div className="text-user-block">`.
- Assistant turns render the same body with no wrapper, so their DOM and CSS are
  unchanged.
- An empty user text still renders `.text-body` (`attachments only` when there
  are attachments), so the wrapper keeps height for the attachment-only case.

```tsx
{entry.role === 'user' ? (
  <div className="text-user-block">{body}</div>
) : (
  body
)}
```

`app/src/styles.css` (user text/attachment selectors only)

```css
.text-user .text-body {
  color: #d3dfed;
}

/* One rule for the whole user block: text body plus attachment strip. */
.text-user-block {
  border-right: 2px solid #315b8c;
  padding-right: 12px;
}
```

The old `.text-user .text-body` `border-left` + `padding-left: 12px` are gone.
There is exactly one border in a user turn: on `.text-user-block`. The strip
(`.transcript-attachments`) and `AttachmentStrip` itself carry no new borders.
`AttachmentStrip` is unchanged and still shared with the composer.

The role line, text alignment, attachment order and attachment sizes are
untouched. Text starts at the column edge; the rule sits 12px to its right.

## Verification

`npm run build` passes (`tsc --noEmit && vite build`) at repo state including
the parallel effort-slice edits.

Browser: Chromium 1440x800 at
`http://127.0.0.1:4173/?session=f0e1d2c3-0000-4000-8000-000000000004`.
That session has one live attachment prompt (`Which tree is in this photo?` + `harvest-list`
+ `image-1.webp`) but no attachment-only turn, so the page response for that
session was fulfilled with a fixture that inserts one extra user event carrying
the same attachment metadata with an empty message body. Everything else was the
real app and real session data.

Measured in the page:

- User block: `border-right: 2px solid rgb(49, 91, 140)`, `border-left: 0`,
  `padding-right: 12px`.
- All four `.text-body` elements inside user turns: no left or right border, no
  left padding.
- Text + attachments turn: strip right/bottom edge inside the container (strip
  bottom 210.2 = container bottom 210.2 in the attachment-only turn); one
  continuous rule from text through chips.
- Attachment-only turn (`ATTACHMENTS ONLY` + strip): same 2px right rule,
  strip inside it.
- Assistant turns: no `.text-user-block`, `.text-body` borders 0 on both sides.
- No double rule (strip and text body have no border).
- `document.scrollWidth` 1440 = `window.innerWidth` 1440; 0 console errors, 0
  page errors.
- Composer: attaching a file through the real input produced
  `.composer-attachments` with 0 borders and an unchanged 1px-bordered chip,
  outside any `.text-user-block`.

Screenshots (viewer-only, not in the repo):

- `%TEMP%\opencode\user-rule\01-full-1440x800.png`
- `%TEMP%\opencode\user-rule\02-user-text-and-attachments.png`
- `%TEMP%\opencode\user-rule\03-user-attachment-only.png`
- `%TEMP%\opencode\user-rule\04-full-with-attachment-only.png`
- `%TEMP%\opencode\user-rule\05-assistant.png`
- `%TEMP%\opencode\user-rule\06-composer-attachments.png`
- raw measurements: `%TEMP%\opencode\user-rule\result.json`

## Limitations

- No real attachment-only user turn exists in the sessions on disk, so that case
  was checked with a route-fulfilled fixture (real component, real CSS). The
  fixture was not written to disk or to the repo.
- The mock gallery (`app/src/mock/mock.css`, `.is-user-rule-right`) is owned by
  another slice and was not touched. Its left/right comparison now sits on top
  of the hard-wired right rule: the "right" variant adds a second border on
  `.text-body` 12px inside the container's rule, and the "left" variant no
  longer shows a left rule. The gallery toggle should be retired or repointed by
  that slice.
- Draft/session header surfaces are owned by the effort slice; nothing here
  touches them.
