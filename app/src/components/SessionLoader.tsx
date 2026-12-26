
export interface SessionLoaderProps {
  label: string
  note?: string
}

/**
 * App-spool loader from brand/loaders.html card 01. The S keeps its shape while
 * a cyan thread leaves the spool on a 1.6s linear loop. Motion pauses, at the
 * same point in the cycle, under prefers-reduced-motion.
 */
export function SessionLoader({ label, note }: SessionLoaderProps) {
  return (
    <div
      className="session-loader"
      role="status"
      aria-live="polite"
    >
      <span className="session-loader-mark" aria-hidden="true">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 32 32"
          width="32"
          height="32"
          fill="none"
          focusable="false"
        >
          <g className="session-loader-spool">
            <rect x="1.6" y="20.4" width="11.2" height="2.3" rx="1.15" fill="#eaf4ff" />
            <rect x="3.9" y="22.2" width="6.6" height="5.6" fill="#73b7ff" />
            <rect x="1.6" y="27.3" width="11.2" height="2.3" rx="1.15" fill="#eaf4ff" />
          </g>
          <path
            d="M10.6 24.7 C19.2 24.7 23.6 21.1 18.6 16.7 C13.6 12.3 12 6.4 20.4 4.7 C23.6 4.1 26.4 5.2 28 7.2"
            stroke="#eaf4ff"
            strokeOpacity=".9"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            className="session-loader-thread"
            d="M10.6 24.7 C19.2 24.7 23.6 21.1 18.6 16.7 C13.6 12.3 12 6.4 20.4 4.7 C23.6 4.1 26.4 5.2 28 7.2"
            pathLength="100"
            stroke="#73b7ff"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      </span>
      <span className="session-loader-label">{label}</span>
      {note ? <span className="session-loader-note">{note}</span> : null}
    </div>
  )
}

export default SessionLoader
