import { Categories, Guide } from '@/components/landing/discovery'
import { Suspense } from 'react'
import { Hero } from '@/components/landing/hero'
import {
  About,
  FinalCta,
  ForInstitutions,
  Governance,
  LiveResourceShowcase,
  ResourceShowcaseLoading,
} from '@/components/landing/sections'

export const dynamic = 'force-dynamic'

export default function LandingPage() {
  return (
    <>
      <Hero />
      <Categories />
      <Suspense fallback={<ResourceShowcaseLoading />}>
        <LiveResourceShowcase />
      </Suspense>
      <Guide />
      <Governance />
      <ForInstitutions />
      <About />
      <FinalCta />
    </>
  )
}
