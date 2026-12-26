import { useMemo, useState, useEffect } from 'react'
import type { Dictation } from '../../useDictation'
import type { DictationModel } from '../../useDictationModel'
import { DictationControl } from '../../components/DictationControl'
import { DictationSetup } from '../../components/DictationSetup'
import { SB_DICTATION, SB_DICTATION_SETUP_STATES } from '../../fixture-kit/specimens/dictation'
import type { Ordered, Story, StoryContext } from './types'

interface DictationPhaseView {
  busy: boolean
  readOnly: boolean
  statusLabel: string
  error: string | null
}

const DICTATION_PHASE_VIEW: Record<Dictation['phase'], DictationPhaseView> = {
  idle: {
    busy: false,
    readOnly: false,
    statusLabel: '',
    error: null,
  },
  loading: {
    busy: true,
    readOnly: true,
    statusLabel: 'starting the local model…',
    error: null,
  },
  listening: {
    busy: true,
    readOnly: true,
    statusLabel: 'listening · release to insert',
    error: null,
  },
  finalizing: {
    busy: true,
    readOnly: true,
    statusLabel: 'finalizing · inserting transcript',
    error: null,
  },
  error: {
    busy: false,
    readOnly: false,
    statusLabel: 'dictation failed · hold to retry',
    error: 'Microphone unavailable: permission was denied.',
  },
}

function dictationFor(variant: string): Dictation {
  const phase: Dictation['phase'] =
    variant === 'listening'
      ? 'listening'
      : variant === 'loading'
        ? 'loading'
        : variant === 'finalizing'
          ? 'finalizing'
          : variant === 'error'
            ? 'error'
            : 'idle'
  return {
    ...SB_DICTATION,
    phase,
    ...DICTATION_PHASE_VIEW[phase],
  }
}

function DictationStory({ variant, platform }: StoryContext) {
  const initial = useMemo(() => dictationFor(variant), [variant])
  const [phase, setPhase] = useState<Dictation['phase']>(initial.phase)
  const [last, setLast] = useState('none yet')
  useEffect(() => {
    setPhase(dictationFor(variant).phase)
    setLast('none yet')
  }, [variant])
  if (platform === 'web') {
    return (
      <div className="sb-panel sb-dictation-story">
        <span className="sb-cell-label">web surface · mic hidden</span>
        <p className="sb-note">
          Dictation is Electron-only. In a browser there is no STT bridge and no
          local model, so the production composer omits the mic entirely. The
          first-use install lives in Settings → Dictation, never in the
          composer. Switch the surface toggle to <b>app</b> to render the local
          fake control; it never starts a recording.
        </p>
      </div>
    )
  }
  const dictation: Dictation = {
    ...initial,
    phase,
    ...DICTATION_PHASE_VIEW[phase],
    statusLabel: DICTATION_PHASE_VIEW[phase].statusLabel,
    start: async () => {
      setPhase('listening')
      setLast('local start · recording')
    },
    stop: () => {
      setPhase('idle')
      setLast('local stop · idle')
    },
    cancel: () => {
      setPhase('idle')
      setLast('local cancel · idle')
    },
  }
  return (
    <div className="sb-panel sb-dictation-story">
      <DictationControl dictation={dictation} disabled={false} />
      <div className="sb-inline-tools">
        <span className="sb-cell-label">local phase</span>
        <span className="sb-readout">{phase}</span>
        <span className="sb-note">
          Last local action: <span className="sb-readout">{last}</span>
        </span>
      </div>
      <p className="sb-note">
        App surface only. This fake Dictation is fully local, and the mic is
        mounted only while the model reports ready. Idle has no bubble until
        hover or focus; loading, listening, finalizing and error each keep a
        two-line status bubble for their phase. The composer never installs the
        model: that first-use setup lives in Settings → Dictation. Pointer down
        on the mic starts the fake listening phase (red fill, 4px dot); release
        stops it. No bridge call, microphone capture or model download happens
        in the storybook.
      </p>
    </div>
  )
}

function DictationSetupStory({ variant }: StoryContext) {
  const [last, setLast] = useState('none yet')
  const key: keyof typeof SB_DICTATION_SETUP_STATES =
    variant in SB_DICTATION_SETUP_STATES
      ? (variant as keyof typeof SB_DICTATION_SETUP_STATES)
      : 'ready'
  const state = SB_DICTATION_SETUP_STATES[key]
  const model: DictationModel = useMemo(
    () => ({
      ...state,
      downloadModel: async () => {
        setLast('download requested · local no-op')
      },
      cancelModelDownload: async () => {
        setLast('cancel requested · local no-op')
      },
      refreshModel: async () => {
        setLast('status check requested · local no-op')
      },
      deleteModel: async () => {
        setLast('delete requested · local no-op')
      },
    }),
    [state],
  )
  return (
    <div className="sb-panel sb-dictation-setup-story">
      <DictationSetup model={model} />
      <div className="sb-inline-tools">
        <span className="sb-cell-label">last local action</span>
        <span className="sb-readout">{last}</span>
        <span className="sb-note">
          No bridge, download, disk write or audio capture runs here.
        </span>
      </div>
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'dictation-control',
    order: 210,
    level: 'controls',
    title: 'DictationControl',
    blurb:
      'The Electron-only composer dictation control: only the 24×24 icon-only hold-to-talk mic, with idle, loading, listening, finalizing and error phases. The mic renders only when the local model is ready. The story uses a fully local fake Dictation.',
    source: 'app/src/components/DictationControl.tsx',
    platformAware: true,
    variants: [
      { id: 'idle', label: 'idle', hint: 'flat mic · idle hint on hover/focus only' },
      { id: 'loading', label: 'loading', hint: 'amber mic · persistent two-line warm-up bubble' },
      { id: 'listening', label: 'listening', hint: 'red fill · persistent two-line stop/insert bubble' },
      { id: 'finalizing', label: 'finalizing', hint: 'amber mic · persistent two-line insert bubble' },
      { id: 'error', label: 'error', hint: 'red retry mic · persistent two-line error bubble' },
    ],
    layout: 'pad',
    previewHeight: 210,
    canvasHeight: 440,
    notes: [
      'The control renders only when the Electron STT bridge exposes a supported Dictation whose model is ready. The web surface therefore shows no mic at all.',
      'Use the web/app surface toggle: web explains that the surface is Electron-only; app renders the fake control.',
      'SB_DICTATION is a local fake: supported true, an idle ready model, and no-op download/cancel/refresh. The story wraps it in local phase state only; start and stop never call the bridge or record audio.',
      'The control is only the mic. MicButton renders a fixed 24×24 button with a 14px glyph and no wrapper, row or first-use panel. Idle is flat; recording/listening fills red and shows the 4px dot; loading/finalizing is amber; error is red with a static dot.',
      'The first-use model setup is no longer in the composer. Settings → Dictation owns unavailable, missing, installing with cancel, unmanaged warning, error/retry and ready; see the Dictation setup story. The composer simply omits the mic until the model is ready.',
      'Idle hints open on hover or focus only. Loading, listening, finalizing and error each keep a persistent two-line status bubble for the whole phase; the bubble is portalled and never changes the mic box or action row.',
    ],
    behavior: [
      'Switch to app to render the fake control; pointer down on the mic sets the local fake to listening, and release returns it to idle.',
      'Switch variants to inspect idle, loading, listening, finalizing and error. The persistent phases open their status bubble immediately; idle waits for hover or focus.',
      'Switch to web to confirm the production gate hides the whole control.',
      'No microphone, model download or bridge call runs in any variant.',
    ],
    accessibility: [
      'The icon-only mic is a native button with aria-pressed and a phase label (“Hold to dictate”, “Stop dictation and insert”, “Starting dictation”, “Finalizing dictation”, “Retry dictation”).',
      'The phase description is supplementary: it is attached with aria-describedby through the shared Tooltip, never a native title. Persistent error bubbles are announced assertively; the other persistent phases are polite.',
      'The hidden web state is explained in text, not left as an empty box. The mic is absent, not a disabled placeholder, whenever the model is not ready.',
    ],
    usedIn: [
      { label: 'Composer (app surface)', href: '#/composites/composer' },
      { label: 'ComposerDock (app surface)', href: '#/composites/composer-dock' },
      { label: 'SessionView, draft state (app surface)', href: '#/views/draft-view' },
    ],
    render: (context) => <DictationStory {...context} />,
  },
  {
    id: 'dictation-setup',
    order: 220,
    level: 'controls',
    title: 'Dictation setup',
    blurb:
      'The only surface that installs or inspects the local speech model: Settings → Dictation in unavailable, missing, installing with progress/cancel, unmanaged warning, error/retry and ready states. No audio is recorded here.',
    source: 'app/src/components/DictationSetup.tsx',
    variants: [
      { id: 'unavailable', label: 'unavailable', hint: 'browser/no bridge · explains the desktop-only model' },
      { id: 'missing', label: 'missing', hint: 'managed model not installed · download action' },
      { id: 'installing', label: 'installing', hint: 'progressbar · bytes/rate · cancel' },
      { id: 'unmanaged', label: 'unmanaged warning', hint: 'external path missing · check again' },
      { id: 'error', label: 'error', hint: 'install failed · retry' },
      { id: 'ready', label: 'ready', hint: 'installed size · custom or managed path' },
    ],
    layout: 'pad',
    previewHeight: 260,
    canvasHeight: 460,
    notes: [
      'The real DictationSetup renders inside Settings → Dictation; the composer never mounts an install panel, row or first-use prompt.',
      'Every state is a real DictationModel fixture: unsupported, a missing managed model, an active download with percent/bytes/rate and cancel, a missing unmanaged override path, an install error and a ready model.',
      'The model download stays local to the machine. This specimen never calls the STT bridge, writes to disk or captures audio; its actions only record the last local request.',
      'The missing state fetches only the pinned Kroko model. The unmanaged state cannot download from here and asks for SKEIN_STT_MODEL or the model at the given path.',
      'The installing state shows an indeterminate bar when percent is null and a labelled progressbar when percent is known; a resumed download says so.',
    ],
    behavior: [
      'Switch variants to inspect unavailable, missing, installing, unmanaged, error and ready.',
      'Click download, cancel, check again or retry; the action is a local no-op and updates the readout only.',
      'The license link is present but never auto-opened; no request is made by the specimen.',
    ],
    accessibility: [
      'Each state is a labelled group (“Local dictation”) with its state and note as real text.',
      'The installing progressbar carries aria-valuemin/max/now and a model-download label; the indeterminate state is aria-hidden.',
      'Errors use role="alert"; the cancel/retry/check-again buttons are native buttons with shared tooltips.',
      'The ready state names the installed size and whether the path is managed or custom.',
    ],
    usedIn: [{ label: 'Settings → Dictation', href: '#/views/settings-modal' }],
    render: (context) => <DictationSetupStory {...context} />,
  },
]
