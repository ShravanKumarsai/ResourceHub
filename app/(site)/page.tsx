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
    <div aria-hidden className="container-page flex items-center gap-6 py-5">
      <div className="h-6 w-40 rounded-md bg-surface" />
      <div className="h-11 w-36 rounded-lg bg-surface" />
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
