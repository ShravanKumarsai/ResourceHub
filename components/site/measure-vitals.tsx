'use client'

import { useReportWebVitals } from 'next/web-vitals'
import { useCallback } from 'react'
import { cleanSamples, vitals, type Sample, type Vital } from '@/lib/resources/campus-benchmark'

// Several callbacks can update the same document, especially on visibility
// changes. Keep one sample per hard navigation, not one per callback.
const current: Sample = {}
let history: Sample[] | undefined

export default function MeasureVitals({update, storageKey}:{update:(rows:Sample[])=>void;storageKey:string}) {
  const report = useCallback(({name,value}:{name:string;value:number})=>{
    if (!vitals.includes(name as Vital)) return
    try {
      const raw = sessionStorage.getItem(storageKey)
      if (raw === null) return
      history ??= cleanSamples(JSON.parse(raw))
      current[name as Vital] = value
      const samples = cleanSamples([...history,current])
      sessionStorage.setItem(storageKey,JSON.stringify(samples))
      update(samples)
    } catch { /* Storage can be revoked while the page is open. */ }
  },[storageKey,update])
  useReportWebVitals(report)
  return null
}
