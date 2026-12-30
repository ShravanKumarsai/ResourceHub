'use client'

import { useReportWebVitals } from 'next/web-vitals'
import { useCallback } from 'react'
import { cleanSamples, groupFor, vitals, type Sample, type Vital } from '@/lib/resources/campus-benchmark'

// Several callbacks can update the same document, especially on visibility
// changes. Keep one sample per hard navigation, not one per callback.
const storageKey = 'rh-campus-vitals-v1'
let current: Sample | undefined
let history: Sample[] | undefined

export default function MeasureVitals() {
  const report = useCallback(({name,value}:{name:string;value:number})=>{
    if (!vitals.includes(name as Vital)) return
    try {
      const raw = sessionStorage.getItem(storageKey)
      if (raw === null) return
      history ??= cleanSamples(JSON.parse(raw))
      const initial = performance.getEntriesByType('navigation')[0]?.name
      current ??= groupFor(initial ? new URL(initial).pathname : location.pathname,
        window.innerWidth, sessionStorage.getItem(storageKey + '-region'))
      current[name as Vital] = value
      const samples = cleanSamples([...history,current])
      sessionStorage.setItem(storageKey,JSON.stringify(samples))
      window.dispatchEvent(new Event('rh-campus-vitals'))
    } catch { /* Storage can be revoked while the page is open. */ }
  },[])
  useReportWebVitals(report)
  return null
}
