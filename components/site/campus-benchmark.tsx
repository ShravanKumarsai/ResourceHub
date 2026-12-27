'use client'

import dynamic from 'next/dynamic'
import { useEffect, useState } from 'react'
import { cleanSamples, summarizeSamples, type Sample } from '@/lib/resources/campus-benchmark'

const MeasureVitals = dynamic(()=>import('./measure-vitals'), {ssr:false})
const key = 'rh-campus-vitals-v1'

export function CampusBenchmark() {
  const [samples,setSamples] = useState<Sample[] | null>(null)
  const [error,setError] = useState(false)
  useEffect(()=>{
    try {
      const raw = sessionStorage.getItem(key)
      if (raw !== null) setSamples(cleanSamples(JSON.parse(raw)))
    } catch { setError(true) }
  },[])
  function start() {
    try {
      sessionStorage.setItem(key,'[]')
      window.location.assign('/')
    } catch { setError(true) }
  }
  function stop() {
    try {
      sessionStorage.removeItem(key)
      window.location.reload()
    } catch { setError(true) }
  }
  const summary = summarizeSamples(samples)
  return <details className="border-t border-white/15 text-sm">
    {samples && <MeasureVitals storageKey={key} update={setSamples} />}
    <summary className="container-page cursor-pointer py-4">{samples?'Campus speed test active':'Campus speed test'}</summary>
    <div className="container-page space-y-3 pb-6">
      <p className="max-w-2xl leading-6 text-white/80">Test homepage speed on your campus connection. Starting opens the home page. This tab keeps up to 100 page measurements during the session. Nothing is transmitted by this test. Downloads contain rounded timings only.</p>
      {error ? <p role="alert">Session storage is unavailable.</p> : samples ? <>
        <p className="max-w-2xl text-white/80">Use the search or sample, then switch tabs and return to finish a reading. Reload the home page to repeat. Use the same phone and connection when comparing deployments. Missing readings are excluded.</p>
        <table className="w-full max-w-lg text-left tabular-nums">
          <caption className="text-left font-semibold">Local 75th percentile</caption>
          <thead><tr><th>Metric</th><th>Count</th><th>p75</th><th>Target</th></tr></thead>
          <tbody>{summary.map(m=><tr key={m.name}>
            <th>{m.name}</th><td>{m.count}</td>
            <td>{m.p75===null?'—':m.p75+(m.unit==='ms'?' ms':'')}</td>
            <td>{m.target===null?'—':'≤ '+m.target+(m.unit==='ms'?' ms':'')}</td>
          </tr>)}</tbody>
        </table>
        <div className="flex flex-wrap gap-4">
          <a className="py-3 underline" href={'data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify({summary,samples}))} download="campus-speed.json">Download timings</a>
          <button className="py-3 underline" onClick={stop}>Stop and clear test</button>
        </div>
      </> : <button className="min-h-11 rounded-lg border border-white/60 px-4" onClick={start}>Start local test</button>}
    </div>
  </details>
}
