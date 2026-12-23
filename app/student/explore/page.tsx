import type { Metadata } from 'next'
import { RouteLink as Link } from '@/components/ui/route-link'
import { Bookmark } from 'lucide-react'
import { Suspense } from 'react'
import { CatalogueResults, type CatalogueProps } from '@/components/explore/catalogue-results'
import { CatalogueSkeleton } from '@/components/explore/catalogue-skeleton'
import { PageHeader } from '@/components/page-header'
import { buttonVariants } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Explore resources' }

export default function StudentExplorePage({ searchParams }: CatalogueProps) {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Explore resources"
        description="Find equipment and spaces, then check a time slot."
        actions={
          <Link href="/student/saved" className={buttonVariants({ variant: 'outline' })}>
            <Bookmark aria-hidden />
            Saved resources
          </Link>
        }
      />
      <Suspense fallback={<CatalogueSkeleton />}>
        <CatalogueResults searchParams={searchParams} student />
      </Suspense>
    </div>
  )
}
