export function ToolLoading({name}:{name:string}) {
  return <div role="status" className="space-y-5">
    <p className="text-sm font-medium text-ink-muted">Loading {name}…</p>
    <div aria-hidden className="grid gap-4 motion-safe:animate-pulse lg:grid-cols-2">
      <div className="col-span-full h-16 rounded-xl bg-surface"/>
      {[0,1].map(i=><div key={i} className="surface-panel space-y-4 p-5">
        <div className="h-6 w-2/3 rounded-md bg-surface"/>
        <div className="h-3 w-full rounded-md bg-surface"/>
        <div className="h-3 w-3/4 rounded-md bg-surface"/>
        <div className="h-11 w-36 rounded-lg bg-surface"/>
      </div>)}
    </div>
  </div>
}
