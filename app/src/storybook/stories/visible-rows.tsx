/** The 2 / 5 / 8 buttons that set the visible queue rows locally. */
export function VisibleRowsButtons({
  visibleRows,
  onPick,
}: {
  visibleRows: number
  onPick: (count: number) => void
}) {
  return (
    <>
      <span className="sb-cell-label">visible rows</span>
      {[2, 5, 8].map((count) => (
        <button
          key={count}
          type="button"
          className="btn btn-small"
          aria-pressed={visibleRows === count}
          onClick={() => onPick(count)}
        >
          {count}
        </button>
      ))}
    </>
  )
}
