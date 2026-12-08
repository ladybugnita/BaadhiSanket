// Placeholder blocks shown while data loads, so the layout does not jump.
export function SkeletonBlock({ height = 16, width = '100%' }) {
  return <span className="skeleton" style={{ height, width }} aria-hidden="true" />
}

export function SkeletonRows({ rows = 4 }) {
  return (
    <div className="skeleton-rows" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => <SkeletonBlock key={i} width={`${92 - (i % 3) * 14}%`} />)}
    </div>
  )
}
