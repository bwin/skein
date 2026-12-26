import { useRef, useEffect } from 'react'
import type { MinimapTurns } from '../../settings'
import { SessionMinimap } from '../../components/SessionMinimap'
import { Transcript } from '../../components/Transcript'
import { SB_MINIMAP_COMBINED_MODEL, SB_COMPACTION_MODEL } from '../../fixture-kit/specimens/turns'
import { SB_LIVE_MODEL, SB_TURN_FOOTERS } from '../../fixture-kit/specimens/audit-models'
import { THINKING_MODEL_BY_VARIANT } from '../../fixture-kit/specimens/thinking'
import { MinimapEdgeStory } from './minimap-edge'
import type { CoverageRow, Ordered, Story, StoryContext } from './types'
import { afterFrames } from './shared'

function MinimapStory({ variant }: StoryContext) {
  const ref = useRef<HTMLElement | null>(null)
  const combined = variant === 'combined'
  const groups = variant === 'groups' || variant === 'thinking'
  const turnsOnly =
    variant === 'turns' ||
    variant === 'turns-visible' ||
    variant === 'turns-hidden'
  const fold = variant === 'fold'
  const mapMode = turnsOnly ? 'turns' : variant === 'density-hover' ? 'density-hover' : 'density'
  const turnMode: MinimapTurns =
    variant === 'turns-visible'
      ? 'visible'
      : variant === 'turns-hidden'
        ? 'hidden'
        : 'hover'
  const model = combined
    ? SB_MINIMAP_COMBINED_MODEL
    : fold
      ? SB_COMPACTION_MODEL
      : groups
        ? THINKING_MODEL_BY_VARIANT.mixed
        : SB_LIVE_MODEL

  // The combined specimen opens every group so the dotted bulk container is
  // visible on entry. The thinking variant only opens its first group.
  useEffect(() => {
    if (variant !== 'thinking' && variant !== 'combined') return
    const dispose = afterFrames(4, () => {
      const heads = ref.current?.querySelectorAll<HTMLButtonElement>(
        '.tool-group-head[aria-expanded="false"]',
      )
      if (!heads) return
      if (combined) {
        heads.forEach((head) => head.click())
        return
      }
      heads[0]?.click()
    })
    return dispose
  }, [variant, combined])

  return (
    <div className="sb-minimap-story">
      <div className="session-transcript-pane">
        <main className="transcript-scroll sb-minimap-scroll" ref={ref}>
          <Transcript
            model={model}
            footers={groups || fold || combined ? undefined : SB_TURN_FOOTERS}
            onFocus={() => {}}
          />
        </main>
        <SessionMinimap
          scrollerRef={ref}
          wide={variant === 'wide'}
          mapMode={mapMode}
          turnMode={turnMode}
        />
      </div>
      <p className="sb-note">
        {combined ? (
          <>
            All three treatments are on: one 1px tick per rendered assistant
            line inside the single half-turn block, a 1px dotted outline around
            a bulk tool group&apos;s call bands at the 7px inset, and a 1px real
            track gap after every 2px status edge. The four-call group opens on
            entry. Ticks, outline and gap are decoration only: the block and
            band boxes keep their measured geometry, and the assistant fill
            drops to the quiet amber so the ticks read.
          </>
        ) : fold ? (
          <>
            The real durable compaction seam is in this transcript. The map
            draws only the plain 1px orange line at the seam; hover or focus its
            invisible 11px hit for the shared tooltip with the real summary/post
            tokens, trigger, pre in → post out and duration. There is no label,
            diamond, glow or percentage, and the line has zero layout height.
          </>
        ) : groups ? (
          <>
            {variant === 'thinking'
              ? 'The first group opens on entry, so the map shows its thinking bands in DOM order between the tool bands.'
              : 'Both tool groups start collapsed. Expand one in the transcript.'}{' '}
            A collapsed group contributes only pinned failed/denied row bands; a
            group with no failures contributes one representative head band.
            Open it and the map replaces that band with every measured row in
            DOM order, including muted-rose thinking bands with no status edge.
            Collapse it again and the same rows return to the pinned-only state;
            there is one mounted row tree, never a second pinned container.
          </>
        ) : (
          <>
            One block per half-turn: a prompt opens the user block, then every
            assistant artifact until the next prompt shares one assistant block.
            Task cards, tool groups and thinking blocks are bands at their
            measured positions. Assistant text stays one half-turn block: its
            rendered lines are marked by 1px ticks inside that block, never by
            one band per line. The preview top aligns to the hovered block top
            and is clamped only by the map box, not centred. The legend side is
            cursor-owned: the top half opens it below the rail, the bottom half
            above; the preview is never consulted. Attachment chips that share
            one visual row merge into one band, while the preview foot still
            counts every attachment as `N tools · M thoughts · K attachments`.
            <br />
            <br />
            Full-turn numbers sit on the left of the track with no leading
            zeros in a reserved 15px lane, and each number carries a 2px tick in
            the 2px gap to the map. A 4px clip margin keeps the first and last
            labels fully visible at the top and bottom edges. Numbering counts
            full user turns, so a user and assistant block share the same turn
            number and N is the user-turn total, not the half-turn block count.
            On hover is the default: the lane is reserved, only the labels fade
            in, and the track cannot move. Visible keeps them on; hidden removes
            the lane and narrows the rail by 15px while the track keeps its
            exact x, width and right edge. No dashed rule is painted. Scroll or
            drag the window; scale is the saved minimap setting (0.02–0.40×;
            default 0.045×) and fits the rail when the scaled content is short.
            <br />
            <br />
            Turns only keeps the blocks, the turn lane and the preview but
            mounts no bands, ticks, container outlines, gap mask or legend
            panel. Density renders all three treatments. Density on hover keeps
            the solid assistant fill and hides the ticks, outline and gap mask
            at rest; hover or focus-within the bands reveals them together
            without changing any geometry.
          </>
        )}
      </p>
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'session-minimap',
    order: 350,
    level: 'composites',
    title: 'SessionMinimap',
    blurb:
      'The production minimap rail beside a real transcript scroller: saved vertical scale, three map modes, full-turn numbering with Visible / On hover / Hidden lane modes, 2px label ticks, half-turn blocks with measured bands, assistant line ticks, a dotted bulk-tool container, a 1px edge gap, click/drag/wheel navigation, the cursor-owned legend, the block-aligned preview, the compaction fold and a 132-turn label-edge specimen.',
    source: 'app/src/components/SessionMinimap.tsx',
    variants: [
      {
        id: 'density',
        label: 'turns + density',
        hint: 'half-turn blocks · measured bands · legend · preview · turn lane on hover',
      },
      {
        id: 'combined',
        label: 'all treatments',
        hint: 'assistant text ticks · dotted bulk-tool container · 1px edge gap · groups open',
      },
      {
        id: 'turns',
        label: 'turns only',
        hint: 'blocks + preview + turn lane · no bands · no legend panel',
      },
      {
        id: 'turns-visible',
        label: 'turn lane visible',
        hint: 'full-turn numbers 1…N always on · 15px lane · 2px ticks',
      },
      {
        id: 'turns-hidden',
        label: 'turn lane hidden',
        hint: 'no numbers · rail narrows 15px · track does not move',
      },
      {
        id: 'edge',
        label: 'turn-label edges',
        hint: '132 turns · 1…132 · 3-digit · 2px ticks · edge clip · mode switch',
      },
      {
        id: 'density-hover',
        label: 'turns + density on hover',
        hint: 'bands fade in without moving the map',
      },
      {
        id: 'wide',
        label: 'wide',
        hint: '132px rail · inline labels on tall bands',
      },
      {
        id: 'groups',
        label: 'group bands',
        hint: 'collapsed pinned/head bands · expand for every row',
      },
      {
        id: 'thinking',
        label: 'thinking bands',
        hint: 'open group · muted-rose thinking bands in DOM order',
      },
      {
        id: 'fold',
        label: 'compaction fold',
        hint: 'plain 1px orange line · shared tooltip',
      },
    ],
    layout: 'transcript',
    previewHeight: 320,
    canvasHeight: 680,
    notes: [
      'One block per half-turn: a prompt opens the user block, then every assistant artifact until the next prompt shares one assistant block. Task cards, tool groups and thinking blocks are bands inside the assistant block at their measured positions. Assistant text stays one half-turn block; its rendered prose lines are marked by 1px ticks inside that block and are not bands.',
      'All three treatments are always on in density: assistant line ticks, a dotted container around a tool group that contributes at least two visible call bands, and a 1px real-track gap after every 2px status edge. The combined variant uses a multi-line fixture with a four-call bulk group that opens on entry.',
      'The dotted container uses the production 3px band inset plus a 4px gutter (7px left/right). It never wraps a thinking row, a standalone tool, the representative head band or a group with only one visible call; each bulk group gets its own outline and multiple groups never share one span.',
      'The edge gap is masked out of the whole half-turn at band-left + 2px (5px normal, 9px container), so the hole reveals the real track under both the parent fill and the child band. It uses the laid-out band top/height and never changes layout.',
      'Density on hover keeps the solid assistant fill and hides ticks, outline and gap mask at rest; hover or focus-within reveals all three with the existing fade and no geometry movement. Turns only mounts no bands, ticks, outline or mask and keeps the solid fill.',
      'The saved scale is a target: a short session fills the rail, a long one scrolls at that scale.',
      'The turn index is a decorative left lane of full-turn numbers with no leading zeros. It is 15px wide (3 digits), each number carries a 2px tick in the gap to the map, and a 4px clip margin keeps the first and last labels fully visible at the map edges. On hover is the default: the lane stays reserved so the track does not move while only the labels fade in. Visible always shows it; hidden removes the lane and narrows the rail by 15px while the track keeps its exact x, width and right edge.',
      'Numbering counts full user turns: a user block and its assistant block share one turn, labels run 1…N, and N is the user-turn total rather than the half-turn block count. The preview header reads `user turn 1 / N` or `assistant turn 1 / N`; the full-map legend footer uses the same N (`N turns · 0% scrolled`). A windowed map shows the window share instead. The preview foot always reads `N tools · M thoughts · K attachments`.',
      'The edge variant uses a 132-turn fixture at the 0.020× target; the short scaled map fills the rail, with label 1 at the top and label 132 at the bottom. Scroll top/end brings the matching transcript turn into view. Both 3-digit and single-digit labels are fully visible at the clip margin; the first user and assistant blocks both preview `turn 1 / 132`, and the legend footer reads 132 turns. Switch Visible / On hover / Hidden in place and the rail narrows by 15px without moving the track; the companion mock scenario shows the same real minimap beside the 44px compact ComposerDock.',
      'Turns only keeps the half-turn blocks, the turn lane and the turn preview but mounts no bands or legend panel. Density keeps bands, legend and preview plus the three treatments; density on hover fades the bands and reveals the ticks, outline and gap mask together without changing geometry.',
      'The preview top aligns to the hovered block top, clamped only by the map box; it is not centred on the cursor. The legend side is cursor-half only: top half → legend below the rail, bottom half → legend above. The preview never decides the side.',
      'Legend: turn fill shows only user and assistant with the real translucent block fills; type · band includes image, document and thinking; status · 2px edge uses the status words and colours of `status.ts`: running, done, failed, queued and launched. The wide rail prints the same words on its band labels. Thinking uses a muted rose/mauve fill and no status edge.',
      'Attachment chips that share one visual row merge into one band while the preview still counts every attachment. Collapsed tool groups contribute only pinned failed/denied row bands; with none pinned they contribute one representative head band. Open groups contribute every tool and thinking row in DOM order.',
      'The fold variant uses the real `system/compact_boundary` seam: the map draws only a plain 1px orange line. Its invisible 11px hit keeps the shared tooltip with post tokens, trigger, pre in → post out and duration; there is no label, diamond or glow.',
    ],
    behavior: [
      'Scroll the transcript or drag the minimap window; click the rail to jump and use the wheel to scroll.',
      'Hover any block in any map mode for its turn preview; it hides on pointer leave and while dragging. The preview top follows the block top.',
      'Hover the top half of the rail to open the legend below it, then the bottom half to open it above. The side follows the pointer, not the preview.',
      'Switch turn lane modes: visible always shows full-turn numbers 1…N with their 2px ticks, hidden removes the lane, hover reserves the lane and fades the numbers in without moving the track.',
      'In the edge variant, label 1 and label 132 are both at the clip margin in the filled rail; scroll top/end brings the matching transcript turn into view. Switch Visible / On hover / Hidden in place and compare the readout: the label count changes while rail width and track x show the reserved lane. The first user and first assistant block both preview `turn 1 / 132`.',
      'Turns-only mode still shows the preview and turn lane; it mounts no legend or bands.',
      'In groups, expand a collapsed group to replace its pinned/head band with every tool and thinking band; collapse it again to return to pinned rows only. The thinking variant opens its first group on entry.',
      'In combined, every group opens on entry. Compare it with density and density-hover: the 1px ticks, dotted container and edge gaps are decoration inside the same block and band boxes, and hovering the rail in density-hover reveals them without moving the rail, track, blocks or bands.',
    ],
    accessibility: [
      'The painted map page, turn lane, legend and preview are aria-hidden: they are a second view of the transcript.',
      'The fold hit is a focusable, labelled control with the shared tooltip; the transcript scroller remains the accessible reading surface.',
      'The turn lane is decorative and duplicated nowhere; the block’s role and text stay the accessible source.',
    ],
    usedIn: [
      { label: 'SessionView', href: '#/views/session-view' },
      { label: 'Mock gallery · Minimap turn-label edges' },
    ],
    render: (context) =>
      context.variant === 'edge' ? (
        <MinimapEdgeStory />
      ) : (
        <MinimapStory {...context} />
      ),
  },
]

export const coverage: Ordered<CoverageRow>[] = [
  {
    file: 'SessionMinimap.tsx',
    order: 300,
    status: 'story',
    story: 'session-minimap',
    note: 'One block per half-turn with measured task/tool/thinking/attachment bands. Assistant prose stays one block; its rendered line rects become 1px ticks inside it (bold/inline-code rects merge to one tick per visual line) and never bands. Density always includes the three treatments: ticks, a dotted 1px outline around a bulk tool group with at least two visible call bands at the 7px inset, and a 1px real-track gap after every 2px status edge at 5px normal / 9px container via a luminance mask on the whole block. Turns-only keeps the blocks, turn lane and turn preview but mounts no bands, ticks, outline or mask; density keeps bands, legend and preview; density on hover keeps the solid assistant fill and hides ticks, outline and mask at rest, revealing all three on hover/focus-within without geometry movement. The combined variant uses multi-line prose and a four-call group opened on entry. The left turn lane uses full user-turn numbers, no leading zeros, 1…N, in a 15px lane; each number carries a 2px tick in the gap to the map and a 4px clip margin keeps the first and last labels visible at the map edges. Visible / on-hover (default) / hidden modes; on hover reserves the lane so the track cannot move, hidden removes it and narrows the rail by 15px while the track keeps its exact x, width and right edge. No dashed line is painted. The edge story runs 132 turns at the 0.020× target; the short map fills the rail with label 1 at the top, label 132 at the bottom and 3-digit ticks visible. Preview top aligns to the block top and is clamped, not centred; the legend side is cursor-half only and never depends on the preview. Preview header reads `user turn 1 / N` or `assistant turn 1 / N`, where N is the user-turn total; the preview foot always reads N tools · M thoughts · K attachments. The full-map legend footer uses the same full-turn count (a windowed map shows the window share). A collapsed tool group contributes only pinned row bands, or one head band when nothing is pinned; an open group contributes every tool and thinking band in DOM order. Attachment chips on one visual row merge into one band while the preview counts every attachment. The fold is a plain 1px orange line with a focusable shared-tooltip hit; no label, diamond or glow. Waiting rails keep the same turn lane: 68px + 15px (64px + 15px ≤1100, 132px + 15px wide); hidden removes the lane.',
  },
  {
    file: 'minimap/MinimapPage.tsx',
    order: 2000,
    status: 'parent',
    note: 'The static map: half-turn blocks with their ticks, bands, dotted containers, wide-rail labels and the compaction line. Memoised; it never receives the scroll position.',
  },
  {
    file: 'minimap/TurnIndex.tsx',
    order: 2010,
    status: 'parent',
    note: 'The left lane with one number per full turn; the edge variant shows labels 1 to 132.',
  },
  {
    file: 'minimap/MinimapLegend.tsx',
    order: 2020,
    status: 'parent',
    note: 'The hover legend. Its status words come from `status.ts`: running, done, failed, queued, launched.',
  },
  {
    file: 'minimap/MinimapPreviewCard.tsx',
    order: 2030,
    status: 'parent',
    note: 'The hover card of one half-turn.',
  },
  {
    file: 'minimap/FoldHits.tsx',
    order: 2040,
    status: 'parent',
    note: 'The focusable 11px hit areas over the compaction lines, with the shared tooltip; the fold variant shows them.',
  },
  {
    file: 'minimap/SessionMinimapWaiting.tsx',
    order: 2050,
    status: 'parent',
    note: 'The inert rail of a draft, before there is a transcript; the draft story of SessionView shows it.',
  },
]
