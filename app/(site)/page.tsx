import { LiveCategories } from '@/components/landing/inventory'
import { Guide } from '@/components/landing/discovery'
import { Suspense } from 'react'
import { Hero, SampleSection } from '@/components/landing/hero'
import {
  ForInstitutions,
  LiveResourceShowcase,
  ResourceShowcaseLoading,
} from '@/components/landing/sections'

export const dynamic = 'force-dynamic'

function CategoryPlaceholder() {
  return (
    <div aria-hidden className="container-page pt-10 pb-12 sm:pt-12 sm:pb-16">
      <div className="mb-5 h-11 w-52 rounded-lg bg-surface" />
      <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:gap-x-5 lg:grid-cols-4">
        {[0,1,2,3].map(i => <div key={i} className="mb-10 aspect-[1.6] rounded-lg bg-surface" />)}
      </div>
    </div>
  )
}

export default function LandingPage() {
  return (
    <>
      <Hero />
      <Suspense fallback={<CategoryPlaceholder />}><LiveCategories /></Suspense>
      <Suspense fallback={<ResourceShowcaseLoading />}>
        <LiveResourceShowcase />
      </Suspense>
      <Guide />
      <Suspense><SampleSection /></Suspense>
      <ForInstitutions />
    </>
  )
}
