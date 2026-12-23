import type { Metadata } from 'next'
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
    <div className="container-page space-y-7 py-8 lg:py-12">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Explore resources</h1>
        <p className="text-ink-muted mt-2 text-[15px]">Find equipment and spaces across participating institutions.</p>
      </header>
      <Suspense fallback={<CatalogueSkeleton />}>
        <CatalogueResults searchParams={searchParams} />
      </Suspense>
    </div>
  )
}
