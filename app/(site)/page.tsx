import { LiveCategories } from '@/components/landing/inventory'
import { Guide } from '@/components/landing/discovery'
import { Suspense } from 'react'
import { Hero } from '@/components/landing/hero'
import {
  ForInstitutions,
  LiveResourceShowcase,
  ResourceShowcaseLoading,
} from '@/components/landing/sections'

export const dynamic = 'force-dynamic'

export default function LandingPage() {
  return (
    <>
      <Hero />
      <Suspense fallback={null}><LiveCategories /></Suspense>
      <Suspense fallback={<ResourceShowcaseLoading />}>
        <LiveResourceShowcase />
      </Suspense>
      <Guide />
      <ForInstitutions />
    </>
  )
}
