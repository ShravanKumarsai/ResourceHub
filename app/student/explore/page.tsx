import { Suspense } from 'react'
import { CatalogueResults, type CatalogueProps } from '@/components/explore/catalogue-results'
import { CatalogueSkeleton } from '@/components/explore/catalogue-skeleton'
import { ExploreHeading } from './heading'

export const metadata = { title: 'Explore resources' }

export default function StudentExplorePage({ searchParams }: CatalogueProps) {
  return (
    <div className="space-y-6">
      <ExploreHeading/>
      <Suspense fallback={<CatalogueSkeleton />}>
        <CatalogueResults searchParams={searchParams} student />
      </Suspense>
    </div>
  )
}
