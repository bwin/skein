import { useState } from 'react'
import { Tooltip } from '../components/Tooltip'
import { FinalizingTooltip } from './FinalizingTooltip'

/**
 * Local tooltip gallery. Every specimen is a real shared `Tooltip`; nothing
 * here posts, uploads, stores or calls a model. The disabled send stays
 * focusable with `aria-disabled` so its reason is reachable without a mouse.
 */
export function MockTooltipPlayground() {
  const [last, setLast] = useState('—')

  return (
    <div className="mock-playground mock-tooltip-playground" data-playground="tooltip">
      <div className="mock-playground-bar">
        <span className="mock-playground-label">supplementary tooltips</span>
        <span className="mock-playground-count">
          hover/focus · persistent phase
        </span>
        <span className="mock-playground-last" aria-live="polite">
          {last}
        </span>
      </div>

      <div className="mock-playground-card mock-tooltip-card">
        <div className="mock-tooltip-row">
          <Tooltip content="Attach files (8 max; 10 MB per image, 25 MB per file, 40 MB per message)">
            <button
              type="button"
              className="mock-tooltip-icon"
              aria-label="Attach files"
              onClick={() => setLast('attach')}
            >
              +
            </button>
          </Tooltip>
          <span className="mock-tooltip-copy">
            icon button · hover or focus
          </span>
        </div>

        <div className="mock-tooltip-row">
          <Tooltip content="Check the exporter entry point before the release build.">
            <span className="mock-tooltip-truncate">
              Check the exporter entry point before the release build.
            </span>
          </Tooltip>
          <span className="mock-tooltip-copy">truncated text · hover</span>
        </div>

        <div className="mock-tooltip-row">
          <Tooltip content="This prompt has already been sent">
            <button
              type="button"
              className="btn mock-tooltip-disabled"
              aria-disabled="true"
              onClick={() => {
                /* visibly disabled; the tooltip explains why */
              }}
            >
              send
            </button>
          </Tooltip>
          <span className="mock-tooltip-copy">
            aria-disabled · focus opens, click is inert
          </span>
        </div>

        <div className="mock-tooltip-row">
          <Tooltip content="Running">
            <span
              className="mock-tooltip-dot"
              role="img"
              aria-label="Running"
              tabIndex={0}
            />
          </Tooltip>
          <span className="mock-tooltip-copy">status dot · hover or focus</span>
        </div>

        <div className="mock-tooltip-row">
          <FinalizingTooltip onAction={() => setLast('finalizing')} />
          <span className="mock-tooltip-copy">
            persistent phase · two lines · stays open
          </span>
        </div>
      </div>

      <p className="mock-playground-note">
        The bubble is fixed and portalled to the document body, so opening it
        never moves this card. It flips below near the top edge, clamps to an
        8px viewport margin, closes on Escape, blur, leave or a pointer press,
        and only one can be open at a time. Idle hints are hover/focus only; a
        loading, listening, finalizing or error phase keeps its two-line status
        bubble open for the phase. No native title attribute remains.
      </p>
    </div>
  )
}
