export default function AccessLoading() {
  return <div role="status" className="space-y-5 motion-safe:animate-pulse">
    <span className="sr-only">Loading institution access…</span>
    <div className="h-9 max-w-xs rounded-lg bg-line" />
    <div className="h-32 rounded-2xl bg-line" />
    <div className="h-56 rounded-2xl border border-line bg-surface" />
  </div>
}
