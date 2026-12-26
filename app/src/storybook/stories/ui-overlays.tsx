import { useRef, useState } from 'react'
import { Tooltip } from '../../components/Tooltip'
import { useHotkeys } from '../../hotkeys'
import type { CoverageRow, Ordered, Story } from './types'
import { DemoDetails, DemoMenu, DemoModal } from './ui-overlays-parts'

function PopoverStory() {
  const [last, setLast] = useState('none yet')
  const [mounted, setMounted] = useState(true)
  return (
    <div className="sb-panel">
      <div className="sb-inline-tools">
        <DemoMenu name="menu a" onPick={(item) => setLast(`a ${item}`)} />
        {mounted ? (
          <DemoMenu
            name="menu b"
            onPick={(item) => setLast(`b ${item}`)}
            onRemove={() => setMounted(false)}
          />
        ) : null}
        <DemoDetails name="details" />
        <input className="settings-input" aria-label="field" />
      </div>
      <p className="sb-note">
        Last local pick: <span className="sb-readout">{last}</span>
      </p>
    </div>
  )
}

function ModalStory() {
  const [last, setLast] = useState('none yet')
  const [picked, setPicked] = useState('none yet')
  return (
    <div className="sb-panel">
      <div className="sb-inline-tools">
        <DemoModal name="settings layer" layer="settings" onDismiss={setLast}>
          <DemoMenu name="menu in modal" onPick={setPicked} />
          <DemoModal name="stacked consent" layer="consent" onDismiss={setLast} />
        </DemoModal>
        <DemoModal name="palette layer" layer="palette" onDismiss={setLast} />
        <DemoModal
          name="consent layer"
          layer="consent"
          dismissOnScrim={false}
          onDismiss={setLast}
        />
      </div>
      <p className="sb-note">
        Last dismissal: <span className="sb-readout">{last}</span> · last menu pick:{' '}
        <span className="sb-readout">{picked}</span>
      </p>
    </div>
  )
}

/** Stand-ins for the composer and a hold-modifier picker on the real registry. */
function EscapeStory() {
  const [taken, setTaken] = useState<string[]>([])
  const [expanded, setExpanded] = useState(true)
  const [holding, setHolding] = useState(false)
  const fieldRef = useRef<HTMLTextAreaElement | null>(null)
  const note = (layer: string) => setTaken((list) => [...list, layer])

  useHotkeys('composer', {
    onEscape: (event) => {
      if (!expanded || event.target !== fieldRef.current) return false
      note('composer')
      setExpanded(false)
    },
  })
  useHotkeys('picker', {
    onKeyDown: (event) => {
      if (event.key === 'Control' && !event.repeat) setHolding(true)
    },
    onKeyUp: (event) => {
      if (event.key === 'Control') setHolding(false)
    },
    onEscape: () => {
      if (!holding) return false
      note('picker')
      setHolding(false)
    },
    onBlur: () => setHolding(false),
    onBlocked: () => setHolding(false),
  })

  return (
    <div className="sb-panel">
      <textarea
        ref={fieldRef}
        className="settings-input"
        aria-label="stand-in composer"
        onFocus={() => setExpanded(true)}
        rows={2}
      />
      <div className="sb-inline-tools">
        <DemoDetails name="details" />
        <DemoModal name="palette layer" layer="palette" onDismiss={() => note('palette')}>
          <DemoModal
            name="consent over palette"
            layer="consent"
            onDismiss={() => note('modal')}
          />
        </DemoModal>
      </div>
      <p className="sb-note">
        composer <span className="sb-readout">{expanded ? 'expanded' : 'folded'}</span>{' '}
        · picker <span className="sb-readout">{holding ? 'held' : 'off'}</span> · Escape
        taken by{' '}
        <span className="sb-readout" data-demo="taken">
          {taken.join(', ') || 'nobody yet'}
        </span>
      </p>
    </div>
  )
}

function ParentHintStory() {
  return (
    <div className="sb-panel">
      <div className="sb-inline-tools">
        <button type="button" className="btn" data-demo="one hint">
          <Tooltip
            content="The whole button opens this; it points at the text."
            attachTo="focusable-parent"
          >
            <span className="sb-tooltip-truncate">one hint on the button’s text</span>
          </Tooltip>
        </button>
      </div>
      <div className="sb-inline-tools">
        <button
          type="button"
          className="btn"
          data-demo="two hints"
          aria-describedby="sb-two-hints-note"
        >
          <Tooltip content="Running" attachTo="focusable-parent">
            <span className="sb-tooltip-dot" aria-hidden="true" />
          </Tooltip>
          <Tooltip content="The full title" attachTo="focusable-parent">
            <span data-demo="title">title</span>
          </Tooltip>
        </button>
        <span className="sb-note" id="sb-two-hints-note">
          Two hints share this button.
        </span>
      </div>
      <div className="sb-inline-tools">
        <Tooltip content="Hover only" attachTo="focusable-parent">
          <span data-demo="plain">plain text, no focusable parent</span>
        </Tooltip>
      </div>
    </div>
  )
}

const shared = {
  level: 'controls',
  layout: 'pad',
  previewHeight: 200,
  canvasHeight: 420,
  usedIn: [],
} as const

export const stories: Ordered<Story>[] = [
  {
    ...shared,
    usedIn: [],
    id: 'overlay-popover',
    order: 1100,
    title: 'Popover and roving list',
    blurb:
      'Two menus and a hover popover on usePopover. One is open at a time, whatever its kind.',
    source: 'app/src/ui/usePopover.ts',
    notes: [
      'Placement flips when the preferred side has no room and keeps 8px to every viewport edge.',
      'No production component uses these hooks yet.',
    ],
    behavior: [
      'Press a trigger to open its menu; arrows wrap, Home and End jump, Tab and Escape close.',
      'Hover or Tab to “details” to open it without moving focus; press it to move focus in.',
      'While a menu is open, hovering “details” does not replace it.',
      '“remove this menu” in menu b unmounts the menu while it is open.',
    ],
    accessibility: [
      'Focus returns to the trigger whenever a popover closes while focus is inside it.',
      'The trigger carries aria-expanded, and aria-controls while the panel exists.',
    ],
    render: () => <PopoverStory />,
  },
  {
    ...shared,
    usedIn: [],
    id: 'overlay-modal',
    order: 1110,
    title: 'Modal',
    blurb: 'The one modal shell on its three layers, with a stacked modal and a menu inside.',
    source: 'app/src/components/ui/Modal.tsx',
    notes: [
      'Open means mounted. It renders in place, so the story stage contains it.',
      'The default look sits in :where() rules; any class from the caller wins.',
      'No production component uses it yet.',
    ],
    behavior: [
      'Escape and a press on the scrim dismiss it; the consent layer ignores the scrim.',
      'Tab stays inside the topmost modal.',
    ],
    accessibility: [
      'Focus moves to the dialog on open and back to the opener on close.',
      'Inside an inert or hidden preview it takes no focus and no keys.',
    ],
    render: () => <ModalStory />,
  },
  {
    ...shared,
    usedIn: [],
    id: 'overlay-escape',
    order: 1120,
    title: 'Escape order',
    blurb:
      'The fixed order of the hotkey registry: popover, modal, palette, composer, picker. One press, one layer.',
    source: 'app/src/hotkeys.ts',
    notes: [
      'The textarea stands in for the composer and Ctrl for a hold picker; both use the real registry.',
    ],
    behavior: [
      'Focus the textarea, hover “details” and press Escape: the popover closes, the composer stays expanded. The next press folds it.',
      'Hold Ctrl with the composer folded and press Escape: the picker ends.',
    ],
    accessibility: ['Escape during text composition closes nothing.'],
    render: () => <EscapeStory />,
  },
  {
    ...shared,
    usedIn: [],
    id: 'overlay-parent-hint',
    order: 1130,
    title: 'Hint on a focusable parent',
    blurb:
      'attachTo="focusable-parent": text or a dot inside a button shows its hint on the button’s hover and focus.',
    source: 'app/src/components/Tooltip.tsx',
    notes: [
      'One hint answers for the whole button. With several, hover shows the one under the pointer and focus shows the first.',
    ],
    behavior: ['Tab through the buttons; the hint opens at the text, not at the button.'],
    accessibility: [
      'aria-describedby is added to the button and keeps the ids already there.',
      'Plain text without a focusable parent stays hover-only.',
    ],
    render: () => <ParentHintStory />,
  },
]

export const coverage: Ordered<CoverageRow>[] = [
  {
    file: 'ui/usePopover.ts',
    order: 1100,
    status: 'story',
    story: 'overlay-popover',
    note: 'With usePopoverHover and overlay-placement: two menus and a hover popover.',
  },
  {
    file: 'ui/useRovingList.ts',
    order: 1105,
    status: 'story',
    story: 'overlay-popover',
    note: 'Arrow, Home, End and Tab handling of both menus.',
  },
  {
    file: 'ui/Modal.tsx',
    order: 1110,
    status: 'story',
    story: 'overlay-modal',
    note: 'The settings, palette and consent layers, a stacked modal, a menu inside a modal.',
  },
  {
    file: 'hotkeys.ts',
    order: 1120,
    status: 'story',
    story: 'overlay-escape',
    note: 'Escape order with the overlay registry; stand-ins for the composer and a picker.',
  },
]
