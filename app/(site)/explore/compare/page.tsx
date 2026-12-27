import { RouteLink as Link } from '@/components/ui/route-link'
import { ArrowLeft } from 'lucide-react'
import { ProjectLists } from '@/components/explore/project-lists'
import { ComparisonTable, ShareShortlist } from '@/components/explore/compare'
import { getPublicShortlist } from '@/lib/resources/queries'
import { shortlistIds } from '@/lib/resources/resource-id'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'
export const metadata = {
  title: 'Research shortlist',
  robots: { index: false, follow: false },
}

export default async function ComparePage({
  searchParams,
}: {searchParams: Promise<{ item?: string | string[] }>}) {
  const ids = shortlistIds((await searchParams).item)
  const items = ids.length ? await getPublicShortlist(ids, await createClient()) : []
  return (
    <div className="container-page space-y-6 py-8 lg:py-12">
      <Link href="/explore" className="group inline-flex min-h-11 text-link items-center gap-2 text-sm font-medium hover:underline">
        <ArrowLeft className="size-4 motion-safe:transition-transform motion-safe:group-hover:-translate-x-1" aria-hidden /> Explore all resources
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-[32px] leading-[1.12] font-semibold tracking-[-.05em] sm:text-[44px]">Research shortlist</h1>
          <p className="text-ink-muted mt-3 text-sm leading-6">
            Compare public equipment listings across institutions. Each lab sets its own booking, training and safety rules.
          </p>
        </div>
        {items.length > 0 && <ShareShortlist key={ids.join()} ids={items.map(item => item.id)} />}
      </div>
      {items.length < ids.length && (
        <p role="status" className="bg-surface rounded-xl p-4 text-sm">
          Some listings are no longer available. Shared links only show currently published resources.
        </p>
      )}
      <ProjectLists ids={items.map(item => item.id)} />
      {items.length ? <ComparisonTable items={items} /> : (
        <p className="rounded-xl border border-dashed border-input bg-canvas p-5 text-sm leading-6 text-ink-muted motion-safe:animate-in motion-safe:fade-in">
          To start a shortlist, select Compare on one to four resource cards in the catalogue.
        </p>
      )}
    </div>
  )
}
