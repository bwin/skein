import { useSessionsStore } from '../../sessions'

/**
 * The fixed-width map rail before the transcript has any measurable events.
 * The draft shell and the first-turn live shell both reserve this exact rail,
 * so the composer and transcript never gain or lose the map column at
 * promotion. It is deliberately inert: there is nothing to scroll or preview.
 */
export function SessionMinimapWaiting({ wide = false }: { wide?: boolean }) {
  const turnMode = useSessionsStore(
    (store) => store.settings.minimapTurns ?? 'hover',
  )
  return (
    <div
      className={`session-minimap is-empty${wide ? ' is-wide' : ''}`}
      data-minimap-turns={turnMode}
      aria-hidden="true"
    >
      <div className="session-minimap-track">
        <div className="session-minimap-waiting">
          <span className="session-minimap-waiting-dot" />
          <span className="session-minimap-waiting-label">waiting</span>
        </div>
      </div>
    </div>
  )
}
