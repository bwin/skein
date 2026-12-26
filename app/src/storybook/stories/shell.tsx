import { useRef, useState, useEffect, useLayoutEffect } from 'react'
import { useSessionsStore } from '../../sessions'
import { SessionView } from '../../components/SessionView'
import { ShellPane } from '../../components/shell/ShellPane'
import { useLiveSession, HARNESS_SESSION_ID, HARNESS_DRAFT } from '../harness'
import { useDictationBridge } from './dictation-bridge'
import type { CoverageRow, Ordered, Story, StoryContext } from './types'

function SessionViewStory({ variant, preview }: StoryContext) {
  const live = useLiveSession(HARNESS_SESSION_ID)
  const frameRef = useRef<HTMLDivElement | null>(null)
  const [railOpen, setRailOpen] = useState(true)
  useEffect(() => {
    setRailOpen(true)
  }, [variant])
  // The loading variant swaps the real fixture entry for a not-yet-loaded one,
  // so SessionView renders its production SessionLoader inside the transcript.
  // The empty variant swaps it for a loaded one with no messages.
  useLayoutEffect(() => {
    if (preview || (variant !== 'loading' && variant !== 'empty')) return
    const previous = useSessionsStore.getState().loaded[HARNESS_SESSION_ID]
    if (!previous) return
    useSessionsStore.setState((state) => ({
      loaded: {
        ...state.loaded,
        [HARNESS_SESSION_ID]: {
          ...previous,
          events: [],
          loaded: variant === 'empty',
          loading: variant === 'loading',
          error: null,
          truncated: false,
          dropped: 0,
          version: 0,
        },
      },
    }))
    return () => {
      useSessionsStore.setState((state) => ({
        loaded: { ...state.loaded, [HARNESS_SESSION_ID]: previous },
      }))
    }
  }, [preview, variant])
  useEffect(() => {
    if (variant !== 'branch') return
    const frame = frameRef.current
    if (!frame) return
    let second = 0
    const first = requestAnimationFrame(() => {
      const card = frame.querySelector<HTMLElement>(
        '.rail .crew-card:not(.crew-main)',
      )
      if (card) {
        card.click()
        return
      }
      // The crew rail is closed below 900px. Use the real title-adjacent
      // selector instead; a preview never opens the portal over the gallery.
      if (preview) return
      const trigger = frame.querySelector<HTMLElement>(
        '.session-head-wrap:not([hidden]) .header-agent-trigger',
      )
      if (!trigger) return
      trigger.click()
      second = requestAnimationFrame(() => {
        frame.ownerDocument
          .querySelectorAll<HTMLElement>('.header-agent-option')[1]
          ?.click()
      })
    })
    return () => {
      cancelAnimationFrame(first)
      if (second) cancelAnimationFrame(second)
    }
  }, [preview, variant])
  if (!live.session || !live.loaded) {
    return <div className="sb-note">Session fixture is unavailable.</div>
  }
  return (
    <div className="sb-app-frame" ref={frameRef}>
      <SessionView
        session={live.session}
        loaded={live.loaded}
        state={live.state}
        model={live.model}
        railVisible={railOpen}
        onToggleRail={() => setRailOpen((value) => !value)}
      />
    </div>
  )
}

function DraftStory({ variant, platform }: StoryContext) {
  const surfaceReady = useDictationBridge(platform)
  const draft = useSessionsStore((state) => state.draft)
  useLayoutEffect(() => {
    const previous = useSessionsStore.getState()
    const previousSelectedId = previous.selectedId
    const previousDraft = previous.draft
    useSessionsStore.setState({
      selectedId: null,
      error: null,
      draft: {
        ...HARNESS_DRAFT,
        permissionMode:
          variant === 'bypass' ? 'bypassPermissions' : 'acceptEdits',
      },
      draftFocus: useSessionsStore.getState().draftFocus + 1,
    })
    return () => {
      useSessionsStore.setState({
        selectedId: previousSelectedId,
        draft: previousDraft,
      })
    }
  }, [variant])
  // The shell focuses the composer when the draft arrives. Keep the story
  // header in view; the focus itself is still correct for typing.
  useEffect(() => {
    let second = 0
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        document.querySelector<HTMLElement>('.sb-main')?.scrollTo({ top: 0 })
      })
    })
    return () => {
      cancelAnimationFrame(first)
      if (second) cancelAnimationFrame(second)
    }
  }, [variant])
  return (
    <div className="sb-app-frame">
      {!surfaceReady ? null : draft ? (
        <ShellPane railVisible={false} />
      ) : (
        <div className="sb-closed-draft">
          <span className="settings-kicker">draft closed</span>
          <p className="sb-note">
            Discard closed the real draft. Start another one with the production
            store action.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => useSessionsStore.getState().openDraft()}
          >
            new draft
          </button>
        </div>
      )}
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'session-view',
    order: 390,
    level: 'views',
    title: 'SessionView',
    blurb:
      'The complete live session: the compact v08 header, transcript, minimap, floating v09 glass composer and crew rail.',
    source: 'app/src/components/SessionView.tsx',
    variants: [
      { id: 'main', label: 'main session' },
      { id: 'branch', label: 'subagent branch' },
      { id: 'loading', label: 'reading from disk' },
      { id: 'empty', label: 'no messages' },
    ],
    layout: 'app',
    previewHeight: 360,
    canvasHeight: 800,
    notes: [
      'Store-backed: selected session, loaded events, state, queue and applied settings all come from fixtures.',
      'Both panes share one header element: the session-list toggle, the title, the agent selector, five right-aligned stats in order (cost, tokens, turns, msgs, agents) and the crew toggle. Selecting a subagent changes its data.',
      'The header has no context ring or status dot and no stop split. The composer carries the context ring and every send/stop action of the main session.',
      'The right-side SidebarToggle replaces the old crew text button; both rail toggles are the same fixed 24×24 control.',
      'The composer floats over a fixed 50vh transcript reserve, so folding or expanding the card never changes transcript geometry.',
      'For a subagent the title is the way back, and the header adds a stop, and the title tooltip says where it sits, its status, model, effort, calls and duration. The header is one line in every state. Only a running subagent can be stopped. The stop and truncation banners show in both panes.',
      'The agents figure counts the agents below the one in view, never itself.',
      'There is no session footer.',
      'The loading variant swaps the fixture for a not-yet-read session, so the real SessionLoader renders inside the transcript.',
      'The empty variant is a read session whose file holds no messages. The fixture session has a cost, so it says “No transcript messages on disk.”; a session that was never used says the draft’s title and “Claude’s reply, tool calls and subagents will stream here.” Both, and a subagent without forwarded messages, use the draft’s spool illustration and sizes with their own text.',
    ],
    behavior: [
      'Toggle the session list with the left rail control; the story owns that state locally.',
      'Change model, effort or permission mode in the composer dock; the stub stores it as the applied setting.',
      'Click a crew card, the header agent selector, or “open” on the task card to enter the branch view.',
      'Cancel a queued prompt in the queue card above the composer; the queue updates locally.',
      'Open the composer send chevron for “stop turn · keep queue” or “stop all · drop queue”.',
      'Type and send: a local user block is appended; no request is made.',
    ],
    accessibility: [
      'The transcript is a labelled main region; the crew is a labelled aside.',
      'The rail toggles derive Show/Hide names and expose aria-pressed.',
      'The composer split names its main action and menu; the session settings are a named group; the context ring is a labelled dialog trigger.',
    ],
    usedIn: [{ label: 'App shell' }],
    render: (context) => <SessionViewStory {...context} />,
  },
  {
    id: 'draft-view',
    order: 400,
    level: 'views',
    title: 'Draft session',
    blurb:
      'The pre-session state of the one session interface: the same header, stats, transcript pane and live Composer, with the empty state where the transcript will appear. Nothing is created until the first send.',
    source: 'app/src/components/shell/useDraftSession.ts',
    platformAware: true,
    variants: [{ id: 'draft', label: 'draft' }],
    layout: 'app',
    previewHeight: 360,
    canvasHeight: 800,
    notes: [
      'The draft is seeded into the real store and shown by the app’s own main pane: SessionView with other data, not a second shell. The session that the first prompt creates keeps the same header, pane and composer elements.',
      'The header is one row, as a session’s is: the draft’s facts are on the title’s tooltip (not started, no session id, or the id of the session a refused first prompt created, the working directory, and that the first send starts claude). The first send moves nothing.',
      'Discard stands left of the figures, so the crew pane button, which is disabled until there is a session, stays where it is when discard goes.',
      'The working directory field takes the server’s default folder when it arrives, if it is empty and the user has not typed in it.',
      'The transcript pane reserves the production map rail from the first paint: the waiting rail (68px + the 15px turn lane at On hover; 64px + 15px under 1100; 132px + 15px wide) holds the column, so the draft content is narrowed exactly as the live transcript will be and promotion cannot gain or lose the map column. A Hidden turn lane removes the 15px.',
      'The empty state carries the masked, dimmed spool illustration above the copy at 320–400px wide; the steps hide at ≤900 so the art and copy fit. This is the production draft at /.',
      'The Composer is the live card, expanded for the first prompt: context ring, attach, the session settings group (model, effort, permission mode), icon-only mic on the app surface, and the split send button. The live Composer still starts compact; the draft opens expanded and carries that state into the first session.',
      'There is no draft settings row. Working directory is the only draft field, above the empty state. Model, effort and permission mode are chosen in the composer’s settings group; they edit the draft locally and go into the create. Bypass shows its warning above the row.',
      'The prompt uses the shared autosize: at most eight lines, then it scrolls inside the card. The draft text persists under the __new__ scope.',
      'The app surface seeds a local dictation bridge and shows the icon-only mic; the web surface has no bridge and hides the control entirely. The fixture bridge never opens the microphone.',
      'The create POST is stubbed and visibly reports the limitation if send is pressed. No session is created in the storybook.',
    ],
    behavior: [
      'Change cwd; it edits the local draft.',
      'The waiting map rail is inert: it has no scroll, drag or preview until the first session has events, but it already reserves the full column including the default turn lane.',
      'Send is disabled until the working directory is set and the prompt is non-empty; the send tooltip and the disabled control name the gate.',
      'The Composer opens expanded for the draft; Escape from the focused prompt folds it to compact with the text kept, and focusing or pointer entry expands it again.',
      'A restored draft prompt places the caret at the end. Exact selectionStart/selectionEnd persistence is a tracked follow-up, not implemented.',
      'Send returns a local error instead of creating a session in the storybook.',
    ],
    accessibility: [
      'The shared Composer is the production card; the prompt is labelled “Prompt”, attach is “Attach files”, and the send tooltip/description names the working-directory gate and shortcut.',
      'The icon-only mic has an accessible phase label and a shared tooltip on the app surface; the web surface omits it rather than leaving an empty slot.',
      'The working-directory field is labelled; the prompt receives focus once the cwd is set.',
      'The settings group is named Session settings; its selects are named Model and Permission mode, its bars Effort.',
    ],
    usedIn: [{ label: 'App shell' }],
    render: (context) => <DraftStory {...context} />,
  },
]

export const coverage: Ordered<CoverageRow>[] = [
  {
    file: 'App.tsx',
    order: 10,
    status: 'parent',
    note: 'Shell composition: AppTitlebar, SessionSidebar, SessionView and McpConsent each have stories. App’s own network wiring is never mounted.',
  },
  {
    file: 'DraftEmpty.tsx',
    order: 160,
    status: 'story',
    story: 'draft-view',
    note: 'The working-directory field and the shared EmptyState (content in shell/empty-content.tsx) with the masked spool (above the copy, 320–400px, steps hidden ≤900). The same element leaves as the inert sheet of the first turn. The pane reserves the waiting map rail from the first paint: 68px plus the 15px turn lane at the default On hover (64px + 15px ≤1100, 132px + 15px wide); a hidden lane removes it.',
  },
  {
    file: 'FirstTurn.tsx',
    order: 170,
    status: 'story',
    story: 'first-turn',
    note: 'The 01c draft → first-session lift: one 960ms progress value, real SessionView/Transcript and its real SessionMinimap inside `.first-turn-transcript`, and an inert DraftEmpty sheet exiting above. The map travels with the transcript from below; there is no live waiting state and no map swap at landing. Only the draft reserves the rail column. The first composer opens expanded. Replay is local and reduced motion is a 360ms opacity crossfade.',
  },
  {
    file: 'SessionView.tsx',
    order: 320,
    status: 'story',
    story: 'session-view',
    note: 'Main, branch and loading variants. Five right-aligned stats, rail toggles, one header element for the main session and a subagent, no header ring, composer context ring, 50vh transcript reserve, real SessionLoader, no footer. A non-done compaction mounts the real trailing seam and passes the same phase plus queued count to the ComposerDock strip; a done boundary stays a transcript entry. The first-turn live map is part of the moving transcript layer.',
  },
  {
    file: 'shell/SessionTop.tsx',
    order: 1800,
    status: 'parent',
    note: 'The header and the banners of the session view, for the main session and a subagent.',
  },
  {
    file: 'shell/SessionHeader.tsx',
    order: 1805,
    status: 'parent',
    note: 'The one header element, one line in every state; main and branch variants, and the draft story. The title\'s tooltip carries the facts, for a subagent after the way back.',
  },
  {
    file: 'shell/HeaderActions.tsx',
    order: 1815,
    status: 'parent',
    note: 'The stop of the branch variant and the discard of the draft story (left of the figures).',
  },
  {
    file: 'shell/SessionBanners.tsx',
    order: 1820,
    status: 'parent',
    note: 'The stop notice, a refused subagent stop and the truncation note. Text bars with no state of their own; no story seeds them.',
  },
  {
    file: 'shell/MainPane.tsx',
    order: 1825,
    status: 'parent',
    note: 'The transcript area and the composer; main and loading variants, and the draft story.',
  },
  {
    file: 'shell/empty-content.tsx',
    order: 2400,
    status: 'parent',
    note: 'What a pane without messages says: the draft’s, a session’s that was never used, a session file with no messages, and a subagent with none forwarded. The draft story, the empty variant of SessionView and a subagent without messages show them.',
  },
  {
    file: 'shell/MainTranscript.tsx',
    order: 1830,
    status: 'parent',
    note: 'The main variant, the loading variant and the first-turn story.',
  },
  {
    file: 'shell/SessionComposer.tsx',
    order: 1835,
    status: 'parent',
    note: 'Wires ComposerDock to the session on screen; ComposerDock has its own story.',
  },
  {
    file: 'shell/TaskPane.tsx',
    order: 1840,
    status: 'parent',
    note: 'The branch variant: prompt, report and child entries in the shared transcript.',
  },
  {
    file: 'shell/CrewPane.tsx',
    order: 1845,
    status: 'parent',
    note: 'CrewRail with its resize handle; CrewRail has its own story.',
  },
  {
    file: 'shell/ShellPane.tsx',
    order: 1850,
    status: 'story',
    story: 'draft-view',
    note: 'Chooses the main pane from the store. The draft story mounts it; the mock gallery does for every session, draft and state scenario.',
  },
  {
    file: 'shell/AppStates.tsx',
    order: 1855,
    status: 'story',
    story: 'offline',
    note: 'Home, opening and offline screens. The offline story shows the block both ways; home and opening have no states of their own, the mock gallery shows them over a seeded store.',
  },
]
