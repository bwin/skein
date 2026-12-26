import type { ReactNode } from 'react'
import { formatMegabytes, formatRate } from '../format'
import type { DictationModel } from '../useDictationModel'
import { Tooltip } from './Tooltip'

interface DictationSetupProps {
  model: DictationModel
}

/** What one state of the setup shows. The panel around it is always the same. */
interface PanelSpec {
  /** Extra class on the panel: `is-ready`, `is-error` … */
  tone?: string
  /** The word after the separator in the title. */
  status: string
  /** A size before the separator in the title. */
  size?: ReactNode
  note: ReactNode
  /** The note is an error: styled as one and announced. */
  alert?: boolean
  actions?: ReactNode
  /** The actions announce changes (install progress). */
  actionsLive?: boolean
  footnote: string
}

function busyLabel(phase: DictationModel['install']): string {
  if (phase === 'migrating') return 'copying the existing local model'
  if (phase === 'downloading') return 'downloading the local model'
  if (phase === 'verifying') return 'verifying the model'
  if (phase === 'extracting') return 'extracting the model'
  return 'installing the model'
}

type License = NonNullable<DictationModel['info']>['license']

function ModelCardLink({ license }: { license: License }) {
  return (
    <Tooltip content={`${license.name} model card`}>
      <a href={license.url} target="_blank" rel="noreferrer">
        Kroko.ai
      </a>
    </Tooltip>
  )
}

/** The note of the two states that still need the model: what it is and who made it. */
function ModelCredit({ license }: { license: License }) {
  return (
    <>
      No audio leaves this machine. Speech recognition by{' '}
      <ModelCardLink license={license} />{' '}
      · {license.name}
    </>
  )
}

function DictationPanel({ spec }: { spec: PanelSpec }) {
  return (
    <div className="settings-dictation">
      <div
        className={`dictation-panel${spec.tone ? ` ${spec.tone}` : ''}`}
        role="group"
        aria-label="Local dictation"
      >
        <div className="dictation-panel-copy">
          <span className="dictation-panel-title">
            local dictation
            {spec.size ? (
              <span className="dictation-panel-size">{spec.size}</span>
            ) : null}
            <span className="dictation-panel-sep">·</span>
            {spec.status}
          </span>
          <span
            className={`dictation-panel-note${
              spec.alert ? ' dictation-panel-error' : ''
            }`}
            role={spec.alert ? 'alert' : undefined}
          >
            {spec.note}
          </span>
        </div>
        {spec.actions ? (
          <div
            className="dictation-panel-actions"
            aria-live={spec.actionsLive ? 'polite' : undefined}
          >
            {spec.actions}
          </div>
        ) : null}
      </div>
      <p className="settings-note">{spec.footnote}</p>
    </div>
  )
}

function installProgress(model: DictationModel): ReactNode {
  const phase = model.install
  const progress = model.progress
  const percent =
    progress?.percent === null || progress?.percent === undefined
      ? null
      : Math.max(0, Math.min(100, progress.percent))
  return (
    <>
      <span className="dictation-panel-phase">
        {percent === null
          ? `${busyLabel(phase)}…`
          : `${busyLabel(phase)} · ${percent}%`}
        {progress?.resumed && phase === 'downloading' ? ' · resuming' : ''}
        {progress && progress.receivedBytes > 0 ? (
          <span className="dictation-panel-bytes">
            {formatMegabytes(progress.receivedBytes)} /{' '}
            {formatMegabytes(progress.totalBytes)}
            {progress.bytesPerSecond
              ? ` · ${formatRate(progress.bytesPerSecond)}`
              : ''}
          </span>
        ) : null}
      </span>
      {percent === null ? (
        <span className="dictation-progress is-indeterminate" aria-hidden="true">
          <span />
        </span>
      ) : (
        <span
          className="dictation-progress"
          role="progressbar"
          aria-label="Model download"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
        >
          <span style={{ width: `${percent}%` }} />
        </span>
      )}
      {phase !== 'migrating' ? (
        <Tooltip content="Stop installing. A partial download resumes next time.">
          <button
            type="button"
            className="btn btn-small"
            onClick={() => void model.cancelModelDownload()}
          >
            cancel
          </button>
        </Tooltip>
      ) : null}
    </>
  )
}

/** The one state the model is in, as the content of the panel. */
function specFor(model: DictationModel): PanelSpec {
  const info = model.info

  if (!model.supported) {
    return {
      tone: 'is-unavailable',
      status: 'not available here',
      note: 'Local dictation runs in the desktop app, where the microphone bridge and the Kroko model live. This browser surface has no speech bridge, so the composer has no mic.',
      footnote:
        'No audio is sent anywhere in either surface; recognition stays on this device.',
    }
  }

  if (!info) {
    return {
      status: 'checking',
      note: model.error ?? 'Reading the local model status…',
      alert: Boolean(model.error),
      actions: model.error ? (
        <button
          type="button"
          className="btn btn-small"
          onClick={() => void model.refreshModel()}
        >
          retry
        </button>
      ) : null,
      footnote: 'The mic appears in the composer only when the local model is ready.',
    }
  }

  if (model.warning) {
    return {
      tone: 'is-warning',
      status: 'model missing',
      note: (
        <>
          No model at <code>{info.modelPath}</code>. Set{' '}
          <code>SKEIN_STT_MODEL</code> or place the model there, then check
          again.
        </>
      ),
      alert: true,
      actions: (
        <button
          type="button"
          className="btn btn-small"
          onClick={() => void model.refreshModel()}
        >
          check again
        </button>
      ),
      footnote:
        'An external model path cannot be downloaded from here; the composer stays without a mic until it exists.',
    }
  }

  if (model.busy) {
    return {
      tone: 'is-installing',
      size: '~68 MB',
      status: 'runs on this device',
      note: <ModelCredit license={info.license} />,
      actions: installProgress(model),
      actionsLive: true,
      footnote:
        'The composer shows no mic until the install finishes. A partial download resumes next time.',
    }
  }

  if (model.install === 'error' || (!model.available && model.error)) {
    return {
      tone: 'is-error',
      status: 'install failed',
      note:
        model.error ??
        info.error?.message ??
        'The local model could not be installed.',
      alert: true,
      actions: (
        <button
          type="button"
          className="btn btn-small btn-primary"
          onClick={() => void model.downloadModel()}
        >
          retry
        </button>
      ),
      footnote:
        'Dictation is unavailable in the composer until the model installs.',
    }
  }

  if (!model.available) {
    return {
      tone: 'is-missing',
      size: '~68 MB',
      status: 'runs on this device',
      note: <ModelCredit license={info.license} />,
      actions: (
        <>
          <span className="dictation-panel-size">
            {formatMegabytes(info.archiveBytes)} download
          </span>
          <Tooltip content="Download the pinned Kroko model once. It stays on this machine.">
            <button
              type="button"
              className="btn btn-small btn-primary"
              onClick={() => void model.downloadModel()}
            >
              download
            </button>
          </Tooltip>
        </>
      ),
      footnote:
        'The mic appears in the composer once the model is installed. Only the pinned Kroko model is fetched; recognition runs locally.',
    }
  }

  return {
    tone: 'is-ready',
    size: formatMegabytes(info.installedBytes || info.expectedBytes),
    status: 'ready',
    note: (
      <>
        Kroko model {info.modelId} · speech recognition by{' '}
        <ModelCardLink license={info.license} />{' '}
        · local only, no audio leaves this machine.
      </>
    ),
    actions: (
      <span className="dictation-panel-size">
        {info.override ? 'custom model path' : 'installed on this device'}
      </span>
    ),
    footnote:
      'Hold the composer mic to dictate; release inserts. Esc cancels. The mic is hidden while the model is missing, installing or failed.',
  }
}

/**
 * Local dictation setup, static in Settings → Dictation.
 *
 * This is the only surface that installs or inspects the speech model; the
 * composer just shows the mic once `useDictationModel` reports the model ready.
 * It never records audio. Every state is the same panel with different content.
 */
export function DictationSetup({ model }: DictationSetupProps) {
  return <DictationPanel spec={specFor(model)} />
}
