export default function Loading() {
  return <main className="container-page py-12" role="status">
    <p className="text-sm text-ink-muted">Loading applications…</p>
    <div aria-hidden className="mt-5 grid gap-5 lg:grid-cols-2 motion-safe:animate-pulse">
      <div className="h-48 rounded-xl bg-surface" /><div className="h-48 rounded-xl bg-surface" />
    </div>
  </main>
}
