# Composer ring move prototype

Standalone prototype for slice G3. It shows the composer's compact bar and
expanded card with **one** context-ring node, and two ways for that ring to get
from the bar's left slot to the action-row slot. The user picks one; W2.4
implements the choice.

**Standalone, no app files touched.** Plain HTML, CSS and JS. It imports no app
source, loads no fonts or scripts from the network, and makes no requests other
than its own three files. Colours, sizes and the 160ms / `cubic-bezier(0.2, 0.8, 0.2, 1)`
fold timing are copied from `app/src/components/composer-dock.css` and
`context-status.css`.

## Open it

- Double-click `index.html` (file://), or
- from this folder: `python -m http.server 8080` and open `http://localhost:8080/`.

## What it shows

- One ring node (`#ring`, `data-context-ring`) rendered in the stage, outside
  both layers, never re-parented and never remounted. Each layer holds an empty
  18px slot; the ring is positioned over the visible layer's slot with a transform.
- The compact bar and the expanded card cross-fade as in the app (opacity,
  4px translate, card height, all 160ms).
- **A Slide:** FLIP. The ring's final transform is set at once; a Web Animation
  plays it from the old slot's position to the new one.
- **B Fade:** a single animation. The ring fades out at the old slot (first
  80ms), jumps, and fades in at the new slot (last 80ms).
- Interrupting a move mid-flight starts from where the ring currently is.
- The ring opens a popover (an absolute overlay, no layout change). Its open
  state survives fold and expand because the node does.

## Controls

| Control | Action |
|---|---|
| Ring motion radios (arrow keys) or `V` | Switch variant A / B |
| Fold / expand button or `E` | Toggle compact / expanded |
| `Esc` in the prompt | Fold |
| Enter / Space on the compact bar | Expand |
| Slow motion (5x) | Stretches the fold to 800ms |
| Ring: Enter / Space, `Esc` | Open / close popover |

`E` and `V` are ignored while typing in the prompt.

## Keyboard order

DOM order is ring, bar, card. Tab is routed by visual order instead:
compact is ring, bar; expanded is prompt, ring, attach, model, send. The hidden
layer is `inert` immediately on toggle. W2.4 needs the same routing (or an
equivalent) because one persistent node cannot sit at both visual positions in
DOM order.

## Reduced motion

With `prefers-reduced-motion: reduce` the ring jumps to the new slot, the layers
and card height swap with no transition, and slow motion has no effect (the
readout shows "reduced").
