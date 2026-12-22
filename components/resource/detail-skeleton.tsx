import { Skeleton } from '@/components/ui/skeleton'

export function DetailSkeleton({ embedded = false }: { embedded?: boolean }) {
  return (
    <div className={embedded ? '' : 'container-page py-8 lg:py-10'} role="status" aria-busy="true">
      <span className="sr-only">Loading resource…</span>
      <Skeleton className="mb-5 h-5 w-48" />
      <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-9 w-2/3" />
          <Skeleton className="h-6" />
          <Skeleton className="bg-surface aspect-[16/9] rounded-2xl" />
          <Skeleton className="h-36 rounded-2xl" />
        </div>
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    </div>
  )
}
