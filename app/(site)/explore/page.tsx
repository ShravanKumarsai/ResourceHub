import type { Metadata } from 'next'
import { RouteLink as Link } from '@/components/ui/route-link'
import { Suspense } from 'react'
import { CatalogueResults, type CatalogueProps } from '@/components/explore/catalogue-results'
import { CatalogueSkeleton } from '@/components/explore/catalogue-skeleton'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Explore resources',
  description:
    'Search laboratory equipment, workshops, and computing resources shared across participating institutions.',
}

export default function ExplorePage({ searchParams }: CatalogueProps) {
  return (
    <div className="min-h-[72vh] bg-canvas">
      <div className="container-page space-y-6 py-7 lg:py-10">
        <header>
          <h1 className="text-[32px] leading-[1.12] font-semibold tracking-[-.05em] sm:text-[44px]">Explore resources</h1>
          <p className="text-ink-muted mt-2 text-[15px]">Compare equipment and base prices. Open a listing to see visitor rates and check booking times in IST.</p>
          <Link href="/discover" className="inline-flex min-h-11 items-center text-sm font-semibold text-link underline underline-offset-4">
            Find a lab by experiment, sample or precision
          </Link>
        </header>
        <Suspense fallback={<CatalogueSkeleton />}>
          <CatalogueResults searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  )
}
