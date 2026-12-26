import { useState, useRef, useLayoutEffect } from 'react'
import { PaneResizer } from '../../components/PaneResizer'
import { SessionLoader } from '../../components/SessionLoader'
import { SidebarToggle } from '../../components/SidebarToggle'
import { SB_PRIMARY_SESSION } from '../../fixture-kit/specimens/store-records'
import type { Ordered, Story, StoryContext } from './types'

function PaneStory({ variant }: StoryContext) {
  const [width, setWidth] = useState(320)
  const [last, setLast] = useState(320)
  const edge = variant === 'left' ? 'left' : 'right'
  return (
    <div className="sb-resizer-story">
      <div className="sb-resizer-viewport">
        <div
          className={`sb-resizer-pane${edge === 'left' ? ' is-left' : ''}`}
          style={{ width }}
        >
          <span className="sb-cell-label">live pane</span>
          <span className="sb-resizer-metric">{width}px</span>
          <PaneResizer
            edge={edge}
            value={width}
            min={220}
            max={480}
            label={`Resize ${edge === 'left' ? 'left' : 'right'} pane`}
            onChange={(next) => {
              setWidth(next)
              setLast(next)
            }}
            onReset={() => {
              setWidth(320)
              setLast(320)
            }}
          />
        </div>
        <div className="sb-resizer-rest">
          <span className="sb-cell-label">canvas</span>
          <span className="sb-note">
            Drag the handle, or focus it and use arrows / Home / End. Reset by
            double-click or Enter.
          </span>
          <span className="sb-readout">last value {last}px</span>
        </div>
      </div>
    </div>
  )
}

function ToggleCell({
  side,
  initialOpen,
  disabled = false,
}: {
  side: 'left' | 'right'
  initialOpen: boolean
  disabled?: boolean
}) {
  const [open, setOpen] = useState(initialOpen)
  const label = side === 'left' ? 'session list' : 'crew pane'
  return (
    <div className="sb-toggle-cell">
      <SidebarToggle
        side={side}
        open={open}
        label={label}
        onToggle={disabled ? undefined : () => setOpen((value) => !value)}
      />
      <div className="sb-toggle-copy">
        <span className="sb-cell-label">
          {side} · {open ? 'open' : 'closed'}
        </span>
        <span className="sb-note">
          {disabled ? 'no handler → disabled' : `aria-pressed=${open}`}
        </span>
      </div>
    </div>
  )
}

function SidebarToggleStory({ variant }: StoryContext) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const [size, setSize] = useState('—')
  const [activeStyle, setActiveStyle] = useState('—')
  useLayoutEffect(() => {
    const element = rootRef.current?.querySelector<HTMLElement>('.sidebar-toggle')
    if (!element) return
    const rect = element.getBoundingClientRect()
    setSize(`${Math.round(rect.width)}×${Math.round(rect.height)}`)
    const active = rootRef.current?.querySelector<HTMLElement>(
      '.sidebar-toggle[aria-pressed="true"]',
    )
    if (!active) {
      setActiveStyle('—')
      return
    }
    const computed = getComputedStyle(active)
    setActiveStyle(
      `fill ${computed.backgroundColor} · icon ${computed.color}`,
    )
  }, [variant])
  return (
    <div className="sb-toggle-story" ref={rootRef}>
      <div className="sb-toggle-grid">
        <ToggleCell side="left" initialOpen={false} />
        <ToggleCell side="left" initialOpen />
        <ToggleCell side="right" initialOpen={false} />
        <ToggleCell side="right" initialOpen />
        <ToggleCell side="left" initialOpen={false} disabled />
      </div>
      <div className="sb-inline-tools">
        <span className="sb-note">
          Measured <span className="sb-readout">{size}px</span> · active{' '}
          <span className="sb-readout">{activeStyle}</span>. The active box stays
          transparent; the accent icon and bar carry the state, and hover/press
          add only a tint. The box never moves.
        </span>
        <span className="sb-note">Production geometry is fixed at 24×24.</span>
      </div>
      <p className="sb-note">
        The bar switches to accent on the pane side when the pane is visible;
        the button itself is flat in every state, including aria-pressed=true. A
        caller that omits `onToggle` gets a genuinely disabled button instead of
        a dead click.
      </p>
    </div>
  )
}

function SessionLoaderStory({ variant }: StoryContext) {
  const reduced = variant === 'reduced-motion'
  return (
    <div className={`sb-loader-story${reduced ? ' is-reduced' : ''}`}>
      <div className="sb-loader-panel">
        <SessionLoader
          label="reading f4b2a91c from disk…"
          note="The transcript appears as the session file is read."
        />
      </div>
      <div className="sb-loader-panel">
        <SessionLoader label="opening session…" note={SB_PRIMARY_SESSION.title} />
      </div>
      <div className="sb-loader-panel sb-loader-panel--wide">
        <SessionLoader
          label={
            reduced
              ? 'prefers-reduced-motion: reduce'
              : '32px spool · 1.6s linear loop'
          }
          note={
            reduced
              ? 'The spool and thread pause at the same point in the cycle; no motion is required to read the state.'
              : 'The S keeps its shape while the cyan thread leaves the spool. Under reduced motion both animations pause.'
          }
        />
      </div>
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'session-loader',
    order: 90,
    level: 'foundations',
    title: 'SessionLoader',
    blurb:
      'The app-spool loader: a 32px inline SVG whose S keeps its shape while a cyan thread leaves the spool on a 1.6s linear loop. Label and note are optional.',
    source: 'app/src/components/SessionLoader.tsx',
    variants: [
      { id: 'reading', label: 'reading from disk' },
      { id: 'reduced-motion', label: 'reduced motion' },
    ],
    layout: 'pad',
    previewHeight: 200,
    canvasHeight: 420,
    notes: [
      'The mark is a 32×32 inline SVG from brand/loaders.html card 01; no image or network request is involved.',
      'The thread uses a dashed stroke and a 1.6s linear dash offset; the spool has a matching 1.6s opacity warm.',
      '`role="status"` and `aria-live="polite"` announce the label, which is the only required prop.',
      'Under prefers-reduced-motion both animations pause at the same point in the cycle; the reduced-motion variant shows that paused state with a story-local class.',
    ],
    behavior: [
      'The loader animates continuously in normal motion; no control is needed.',
      'Switching to `reduced-motion` pauses the thread and spool and changes the copy to explain why.',
    ],
    accessibility: [
      'The host is a polite live region; the SVG is aria-hidden and focusable="false".',
      'Label and note are real text, so the loading state survives high contrast and reduced motion.',
    ],
    usedIn: [
      { label: 'SessionView opening state', href: '#/views/session-view' },
      { label: 'App shell opening state' },
    ],
    render: (context) => <SessionLoaderStory {...context} />,
  },
  {
    id: 'pane-resizer',
    order: 150,
    level: 'controls',
    title: 'PaneResizer',
    blurb:
      'The vertical drag handle for the session rail and crew pane. Pointer, keyboard and reset all work locally.',
    source: 'app/src/components/PaneResizer.tsx',
    variants: [
      { id: 'right', label: 'right edge' },
      { id: 'left', label: 'left edge' },
    ],
    layout: 'pad',
    previewHeight: 230,
    canvasHeight: 420,
    notes: [
      'Dragging away from the pane grows it.',
      'Shift+arrow changes the step from 16 to 48px.',
      'Double-click or Enter resets to the production default.',
    ],
    behavior: ['Drag the handle, or focus it and use arrows / Home / End.'],
    accessibility: [
      'role="separator" with aria-orientation and aria-valuenow/min/max.',
      'Keyboard focus is visible on the handle.',
    ],
    usedIn: [
      { label: 'SessionSidebar', href: '#/views/session-sidebar' },
      { label: 'SessionView crew pane', href: '#/views/session-view' },
    ],
    render: (context) => <PaneStory {...context} />,
  },
  {
    id: 'sidebar-toggle',
    order: 170,
    level: 'controls',
    title: 'SidebarToggle',
    blurb:
      'The fixed 24×24 flat rail toggle, left and right, open and closed. Closed shows the rail as a muted outline; open switches the icon and bar to accent with no filled background — only hover and press add a tint.',
    source: 'app/src/components/SidebarToggle.tsx',
    layout: 'pad',
    previewHeight: 190,
    canvasHeight: 400,
    notes: [
      'Geometry is fixed at 24×24 in the production stylesheet; the story measures the rendered box and prints it.',
      'The button is flat in every state: transparent border and background at rest and while aria-pressed=true; open changes the icon and bar colour to accent.',
      'Hover and press add the normal accent tint only; they never change the box or the layout.',
      'The accent bar sits on the pane side for a right rail and on the left side for a left rail.',
      '`open` drives aria-pressed; the visible action is derived as Show/Hide plus the pane label.',
      'Omitting `onToggle` yields a genuinely disabled button, shown as the fifth specimen.',
    ],
    behavior: [
      'Click any enabled specimen to swap its local pressed state.',
      'Hover or press an active toggle to see the tint; the transparent active fill returns at rest.',
      'The disabled specimen ignores pointer and keyboard activation.',
    ],
    accessibility: [
      'Native button with aria-pressed and a derived aria-label plus shared tooltip.',
      'Focus uses the shared accent outline and never changes the box size.',
      'Disabled is a real disabled attribute, not a CSS-only state.',
    ],
    usedIn: [
      { label: 'SessionView header', href: '#/views/session-view' },
      { label: 'Branch header', href: '#/views/session-view' },
      { label: 'AppTitlebar', href: '#/views/app-titlebar' },
    ],
    render: (context) => <SidebarToggleStory {...context} />,
  },
]
