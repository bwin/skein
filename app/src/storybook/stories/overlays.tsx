import { useState, useRef, useEffect, useMemo, useLayoutEffect } from 'react'
import { useSessionsStore } from '../../sessions'
import { CommandPalette } from '../../components/CommandPalette'
import { McpConsent } from '../../components/McpConsent'
import { SplitButton } from '../../components/SplitButton'
import { OtherMenus } from './overlays-menus-extra'
import { SB_MCP_CONSENT } from '../../fixture-kit/specimens/surfaces'
import type { CoverageRow, Ordered, Story, StoryContext } from './types'
import { SendGlyph } from './shared'

function SplitButtonStory({ variant, preview }: StoryContext) {
  const [last, setLast] = useState('none yet')
  const rootRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    setLast('none yet')
  }, [variant])
  // The danger variant opens its menu after mount so the red row is visible.
  // Previews stay closed: their portal would escape the inert specimen card.
  useEffect(() => {
    if (variant !== 'danger-item' || preview) return
    let frame = 0
    const first = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        rootRef.current
          ?.querySelector<HTMLButtonElement>('.split-button-chev')
          ?.click()
      })
    })
    return () => {
      cancelAnimationFrame(first)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [preview, variant])
  const iconOnly = variant === 'primary'
  const items =
    variant === 'danger-item'
      ? [
          {
            label: 'queue prompt',
            description: 'Hold this prompt until the current turn ends.',
            hint: 'enter',
            onSelect: () => setLast('queued prompt'),
          },
          {
            label: 'stop turn · drop prompt',
            description: 'Stop the running turn and discard this prompt.',
            danger: true,
            onSelect: () => setLast('danger item'),
          },
        ]
      : [
          {
            label: 'queue prompt',
            description: 'Hold this prompt until the current turn ends.',
            hint: 'enter',
            onSelect: () => setLast('queued prompt'),
          },
          {
            label: 'open in a new session',
            description: 'Start a second session with this prompt.',
            onSelect: () => setLast('new session'),
          },
        ]
  return (
    <div className="sb-split-story" ref={rootRef}>
      <div className="sb-split-row">
        <SplitButton
          label="Send prompt"
          hint="Send prompt (Enter)"
          icon={<SendGlyph />}
          menuLabel="Prompt options: queue or stop"
          mainDisabled={variant === 'main-disabled'}
          onClick={() => setLast('main send')}
          items={items}
        >
          {iconOnly ? undefined : 'send'}
        </SplitButton>
        <span className="sb-cell-label">
          {iconOnly
            ? 'icon-only main · composer send'
            : variant === 'main-disabled'
              ? 'main disabled · chevron stays live'
              : variant === 'danger-item'
                ? 'danger row in the open menu'
                : 'label + icon main'}
        </span>
      </div>
      {variant === 'two-menus' ? <OtherMenus /> : null}
      <div className="sb-inline-tools">
        <span className="sb-note">
          Last local action: <span className="sb-readout">{last}</span>. Open the
          chevron; the 10d menu is on the popover surface, portalled and fixed. It closes on
          Esc or an outside click, and every row is local.
        </span>
      </div>
    </div>
  )
}

// On the body, like a real key press: the hotkey registry listens on the
// document and checks the event target.
function dispatchPaletteShortcut() {
  document.body.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'k',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    }),
  )
}

function PaletteStory({ variant, preview }: StoryContext) {
  const selectedId = useSessionsStore((state) => state.selectedId)
  const draft = useSessionsStore((state) => state.draft)
  useEffect(() => {
    const previousScroll = window.scrollY
    let second = 0
    const first = requestAnimationFrame(() => {
      if (!document.querySelector('.palette-backdrop')) dispatchPaletteShortcut()
      second = requestAnimationFrame(() => {
        const input = document.querySelector<HTMLInputElement>('.palette-input')
        if (input && variant === 'sessions') {
          const setter = Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            'value',
          )?.set
          setter?.call(input, '@sess ')
          input.dispatchEvent(new Event('input', { bubbles: true }))
        }
        if (preview) {
          input?.blur()
          window.scrollTo(0, previousScroll)
        }
      })
    })
    return () => {
      cancelAnimationFrame(first)
      if (second) cancelAnimationFrame(second)
    }
  }, [preview, variant])
  return (
    <div className="sb-palette-story">
      <div className="sb-palette-trigger">
        <span className="sb-cell-label">CommandPalette · mounted closed</span>
        <button
          type="button"
          className="btn"
          onClick={() => {
            if (!document.querySelector('.palette-backdrop')) dispatchPaletteShortcut()
          }}
        >
          open palette · ctrl k
        </button>
        <span className="sb-palette-status">
          selected {selectedId ? selectedId.slice(0, 8) : 'none'} ·{' '}
          {draft ? 'draft open' : 'no draft'}
        </span>
      </div>
      <CommandPalette />
    </div>
  )
}

function mcpRequestFor(variant: string) {
  if (variant !== 'error') return SB_MCP_CONSENT
  return {
    ...SB_MCP_CONSENT,
    info: {
      ...SB_MCP_CONSENT.info,
      servers: [],
      hash: null,
      error:
        'Unexpected token } in JSON at position 214. Fix the file, or start without project servers.',
    },
  }
}

function McpConsentStory({ variant }: StoryContext) {
  const [seed, setSeed] = useState(0)
  const [last, setLast] = useState('none yet')
  const request = useMemo(() => mcpRequestFor(variant), [variant])
  const pending = useSessionsStore((state) => state.mcpConsent !== null)
  useLayoutEffect(() => {
    const previous = useSessionsStore.getState()
    const previousConsent = previous.mcpConsent
    const previousResolve = previous.resolveMcpConsent
    useSessionsStore.setState({
      mcpConsent: request,
      resolveMcpConsent: (decision) => {
        setLast(
          decision.cancel
            ? 'cancelled'
            : decision.servers && decision.servers.length > 0
              ? `approved ${decision.servers.length} server${
                  decision.servers.length === 1 ? '' : 's'
                }`
              : 'start without project servers',
        )
        useSessionsStore.setState({ mcpConsent: null })
      },
    })
    return () => {
      useSessionsStore.setState({
        mcpConsent: previousConsent,
        resolveMcpConsent: previousResolve,
      })
    }
  }, [request, seed])
  return (
    <div className="sb-mcp-story">
      <McpConsent />
      {/* Mounted as in the app shell: Ctrl/Cmd+K does nothing while the sheet is open. */}
      <CommandPalette />
      {!pending ? (
        <div className="sb-mcp-review">
          <span className="settings-kicker">consent resolved locally</span>
          <p className="sb-note">
            Decision: <span className="sb-readout">{last}</span>. No session was
            created and no server was started.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setSeed((value) => value + 1)}
          >
            reopen consent
          </button>
        </div>
      ) : null}
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'split-button',
    order: 160,
    level: 'controls',
    title: 'SplitButton',
    blurb:
      'The attached split action: the main send stays primary; the chevron opens a 10d popover-surface menu for its stop or queue options.',
    source: 'app/src/components/SplitButton.tsx',
    variants: [
      { id: 'default', label: 'default' },
      { id: 'primary', label: 'primary · icon' },
      { id: 'main-disabled', label: 'disabled main' },
      { id: 'danger-item', label: 'danger item' },
      { id: 'two-menus', label: 'three menus' },
    ],
    layout: 'pad',
    previewHeight: 160,
    canvasHeight: 340,
    notes: [
      'The main action and the chevron share one 25px family-10 primary fill.',
      'The menu is the 10d attached panel: the popover surface (#0b1016, 1px #2b3745 border, 3px radius); the main stays primary.',
      'mainDisabled leaves the menu trigger reachable; disabled disables both.',
      'The danger row is separated by a rule and only appears inside the menu.',
      'The menu is portalled and fixed so no ancestor overflow can clip it.',
    ],
    behavior: [
      'Click the main fill to record a local action; open the chevron for the menu.',
      'Escape, Tab and an outside click close the menu; arrows, Home and End move focus. Opening another menu closes this one.',
      'The danger variant opens its menu after mount so the red row is visible.',
      'The three-menus variant puts a second split button and the agent selector beside it: opening one closes the others.',
    ],
    accessibility: [
      'role="group" around a labelled main button and a labelled menu trigger.',
      'The menu uses role="menu" and role="menuitem"; disabled items are skipped.',
      'Closing with Escape returns focus to the chevron.',
    ],
    usedIn: [
      { label: 'Composer send', href: '#/composites/composer' },
      { label: 'ComposerDock send', href: '#/composites/composer-dock' },
    ],
    render: (context) => <SplitButtonStory {...context} />,
  },
  {
    id: 'command-palette',
    order: 440,
    level: 'views',
    title: 'CommandPalette',
    blurb:
      'The real command palette, opened by the production Ctrl/Cmd+K shortcut. Type @ to search sessions.',
    source: 'app/src/components/CommandPalette.tsx',
    variants: [
      { id: 'commands', label: 'commands' },
      { id: 'sessions', label: 'sessions' },
    ],
    layout: 'overlay',
    previewHeight: 330,
    canvasHeight: 660,
    notes: [
      'No open prop was added: the story dispatches the real keyboard shortcut on the body.',
      'The palette is the shared Modal on the palette layer: Tab stays on the input, Escape closes it, and a modal above it (Settings, consent) blocks Ctrl/Cmd+K.',
      'The overlay is contained by a story-only transformed stage.',
      'A missing API does not matter; selection and commands are store stubs.',
    ],
    behavior: [
      'The palette opens automatically for the story; close it with Esc, Ctrl/Cmd+K or the backdrop.',
      'Reopen with the trigger or Ctrl/Cmd+K.',
      'Type @sess to filter sessions; arrows and Enter work.',
      'New session opens the real draft; copy uses the clipboard fallback.',
    ],
    accessibility: [
      'role="dialog" with aria-modal; the input is a combobox with aria-controls.',
      'The active option is exposed with aria-activedescendant.',
      'Focus returns to the previously focused element on close.',
    ],
    usedIn: [{ label: 'App shell' }],
    render: (context) => <PaletteStory {...context} />,
  },
  {
    id: 'mcp-consent',
    order: 450,
    level: 'views',
    title: 'McpConsent',
    blurb:
      'The project .mcp.json consent sheet: server checkboxes, secret/risk tags, select all/clear, and start-with/without/cancel decisions. Every decision is local.',
    source: 'app/src/components/McpConsent.tsx',
    variants: [
      { id: 'servers', label: 'project servers' },
      { id: 'error', label: 'invalid .mcp.json' },
    ],
    layout: 'overlay',
    previewHeight: 360,
    canvasHeight: 760,
    notes: [
      'The real sheet is seeded from a fixture McpConsentRequest; the store is restored when the story unmounts.',
      'Selection is component-local; the story replaces resolveMcpConsent with a local stub that records the decision and closes the sheet.',
      'No server is started and no session is created. Reopen consent re-seeds the same fixture.',
      'The invalid variant shows the read-error panel where no server can be approved.',
      'The sheet is scoped inside the story stage for previews and details, matching the app-level fixed scrim.',
      'The palette is mounted closed beside it, as in the app: Ctrl/Cmd+K does nothing while the sheet is open.',
      'It is the shared Modal on the consent layer with dismissOnScrim off: a press on the scrim does nothing, only Escape and the three buttons decide.',
    ],
    behavior: [
      'Toggle server checkboxes; select all and clear update the local count.',
      'Start with N approved is disabled at 0; start without and cancel resolve locally and show the recorded decision.',
      'Reopen consent seeds the sheet again; the error variant cannot select servers.',
    ],
    accessibility: [
      'role="dialog" with aria-modal, aria-labelledby and aria-describedby; focus moves into the sheet.',
      'Tab is trapped, Escape cancels, and focus returns to the previous element on close.',
      'Each server is a labelled checkbox with a readable command and risk line.',
    ],
    usedIn: [{ label: 'App shell (project MCP gate)' }],
    render: (context) => <McpConsentStory {...context} />,
  },
]

export const coverage: Ordered<CoverageRow>[] = [
  {
    file: 'CommandPalette.tsx',
    order: 40,
    status: 'story',
    story: 'command-palette',
    note: 'Opened with the real Ctrl/Cmd+K shortcut inside a contained stage.',
  },
  {
    file: 'HeaderAgentSelect.tsx',
    order: 210,
    status: 'story',
    story: 'header-agent-select',
    note: 'Main, branch and no-agents states of the real dropdown; the trigger is transparent at rest and the detail view opens the 300px portalled menu on the popover surface.',
  },
  {
    file: 'McpConsent.tsx',
    order: 240,
    status: 'story',
    story: 'mcp-consent',
    note: 'The real sheet seeded with a project .mcp.json fixture; selection and resolve are local, and the store is restored on unmount.',
  },
  {
    file: 'SplitButton.tsx',
    order: 350,
    status: 'story',
    story: 'split-button',
    note: 'Default, icon-only primary, disabled main and danger-item states; the 300px 10d menu is on the popover surface and is live and portalled.',
  },
  {
    file: 'Tooltip.tsx',
    order: 380,
    status: 'story',
    story: 'tooltip',
    note: 'Shared fixed/portalled bubble: hover delay, immediate keyboard focus, Escape/blur/leave close, viewport flip and clamp, one open at a time, aria-disabled focus target, reduced-motion fallback and no layout reflow. Persistent phase statuses stay open as two-line bubbles with aria-live (assertive for error, polite otherwise) while pointer/focus still work; idle hints remain hover/focus only, and no native title is used.',
  },
]
