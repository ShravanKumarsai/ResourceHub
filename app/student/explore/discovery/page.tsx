import { Suspense } from 'react'
import { DiscoveryResults } from '@/app/(site)/discover/results'
import type { CatalogueProps } from '@/components/explore/catalogue-results'
import { CatalogueSkeleton } from '@/components/explore/catalogue-skeleton'
import { ExploreHeading } from '../heading'

export const metadata = { title: 'Research discovery' }

export default function StudentDiscovery({searchParams}: CatalogueProps) {
  return <div className="space-y-6">
    <ExploreHeading research/>
    <Suspense fallback={<CatalogueSkeleton/>}>
      <DiscoveryResults searchParams={searchParams} embedded/>
    </Suspense>
  </div>
}
