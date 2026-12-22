import { Skeleton } from '@/components/ui/skeleton'

export function CatalogueSkeleton() {
  return (
    <div role="status" aria-busy="true" className="grid gap-7 lg:grid-cols-[248px_minmax(0,1fr)]">
      <span className="sr-only">Loading resources…</span>
      <div className="border-line bg-card hidden space-y-5 rounded-2xl border p-5 lg:block">
        <Skeleton className="mb-8 h-6 w-24" />
        {Array.from({ length: 12 }, (_, i) => (
          <Skeleton key={i} className="h-4 w-full even:w-3/4" />
        ))}
      </div>
      <div>
        <Skeleton className="bg-card h-12 rounded-xl" />
        <Skeleton className="mt-5 h-5 w-32" />
        <div className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <div className="border-line bg-card overflow-hidden rounded-2xl border" key={i}>
              <Skeleton className="bg-surface aspect-[16/10] rounded-none" />
              <div className="space-y-4 p-5">
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-6 w-5/6" />
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="mt-8 h-5" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
