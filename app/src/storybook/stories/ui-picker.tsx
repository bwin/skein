import type { CoverageRow, Ordered, Story } from './types'
import { FollowStory } from './ui-picker-follow'
import { HoldPickerStory } from './ui-picker-hold'
import { PickerHudStory } from './ui-picker-hud'

export const stories: Ordered<Story>[] = [
  {
    id: 'ui-picker-hud',
    order: 1300,
    level: 'foundations',
    title: 'PickerHud',
    blurb: 'The strip and the row badge of the hold-modifier pickers, in both rails.',
    source: 'app/src/components/ui/PickerHud.tsx',
    layout: 'pad',
    previewHeight: 320,
    canvasHeight: 3900,
    notes: [
      'Nothing in the host moves when the strip and the badges show, at 1440, 800 and 480.',
      'The badge is out of flow. The strip takes the 31px at the end of the rail that it takes today.',
    ],
    behavior: ['Static specimens.'],
    accessibility: ['The strip is a polite status; badges are hidden from assistive technology.'],
    usedIn: [{ label: 'SessionSidebar and CrewRail' }],
    render: () => <PickerHudStory />,
  },
  {
    id: 'ui-hold-picker',
    order: 1310,
    level: 'controls',
    title: 'useHoldPicker',
    blurb: 'Hold Ctrl or Alt, type a number or press the arrows, release to open. A closed list peeks while held.',
    source: 'app/src/ui/useHoldPicker.ts',
    layout: 'pad',
    previewHeight: 320,
    canvasHeight: 520,
    notes: [
      'Both pickers are the same hook with another modifier.',
      'The modifier pressed last owns the keyboard; the other one has to be released and pressed again.',
      'The lists use usePeekablePane with local state, so nothing is stored here.',
    ],
    behavior: [
      'Escape, a modal or leaving the window ends a hold without opening anything.',
      'Toggling a list while it peeks keeps it open.',
    ],
    accessibility: ['The strip announces the target of the typed number.'],
    usedIn: [{ label: 'App and SessionView (W2.1)' }],
    render: () => <HoldPickerStory />,
  },
  {
    id: 'ui-follow-end',
    order: 1320,
    level: 'controls',
    title: 'useStickToBottom',
    blurb: 'A scroller that starts at its end and follows new content until the reader scrolls up.',
    source: 'app/src/ui/useStickToBottom.ts',
    layout: 'pad',
    previewHeight: 320,
    canvasHeight: 540,
    notes: [
      'Within 80px of the end the view follows again.',
      'A row the reader opens or closes stays where it is; new messages are still followed.',
      'The tool row, the compaction seam and the assistant turn are the production components; the story sizes their bodies.',
    ],
    behavior: [
      'Change the content with the buttons; scroll up to stop following.',
      'Open a row at the end with the mouse or the keyboard, then add a message.',
    ],
    accessibility: ['The demo scroller is a focusable region.'],
    usedIn: [{ label: 'SessionView, main and subagent pane (W2.1)' }],
    render: () => <FollowStory />,
  },
]

export const coverage: Ordered<CoverageRow>[] = [
  { file: 'ui/PickerHud.tsx', order: 1300, status: 'story', story: 'ui-picker-hud', note: 'Strip and badge in the session and crew rail hosts.' },
  { file: 'ui/useHoldPicker.ts', order: 1310, status: 'story', story: 'ui-hold-picker', note: 'Hook, shown through two demo lists.' },
  { file: 'ui/usePeekablePane.ts', order: 1320, status: 'story', story: 'ui-hold-picker', note: 'Hook, shown through the panes of the same demo.' },
  { file: 'ui/useStickToBottom.ts', order: 1330, status: 'story', story: 'ui-follow-end', note: 'Hook, shown through one scroller.' },
]
