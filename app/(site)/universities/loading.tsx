export default function Loading() {
  return (
    <div className="container-page space-y-5 py-10" role="status">
      <span className="sr-only">Loading universities…</span>
      <div className="h-10 w-60 rounded-lg bg-line-muted motion-safe:animate-pulse" />
      <div className="h-32 rounded-xl bg-surface motion-safe:animate-pulse" />
      <div className="grid gap-4 md:grid-cols-2">
        {[0, 1].map(id => <div key={id} className="h-56 rounded-xl bg-surface motion-safe:animate-pulse" />)}
      </div>
    </div>
  )
}
