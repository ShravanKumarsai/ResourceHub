'use client'

import { useEffect, useState } from 'react'
import { cleanSamples, regions, summarizeGroups, summarizeSamples, type Sample } from '@/lib/resources/campus-benchmark'

const key = 'rh-campus-vitals-v1'

export function CampusBenchmark() {
  const [samples,setSamples] = useState<Sample[] | null>(null)
  const [error,setError] = useState(false)
  const [region,setRegion] = useState('Unspecified')
  useEffect(()=>{
    function refresh() {
      try {
        const raw = sessionStorage.getItem(key)
        if (raw !== null) setSamples(cleanSamples(JSON.parse(raw)))
      } catch { setError(true) }
    }
    refresh()
    window.addEventListener('rh-campus-vitals', refresh)
    return () => window.removeEventListener('rh-campus-vitals', refresh)
  },[])
  function start() {
    try {
      sessionStorage.setItem(key+'-region', region)
      sessionStorage.setItem(key,'[]')
      window.location.assign('/')
    } catch { setError(true) }
  }
  function stop() {
    try {
      sessionStorage.removeItem(key)
      sessionStorage.removeItem(key+'-region')
      window.location.reload()
    } catch { setError(true) }
  }
  const summary = summarizeSamples(samples)
  const groups = summarizeGroups(samples)
  return <details className="border-t border-white/15 text-sm">
    <summary className="container-page cursor-pointer py-4">{samples?'Campus speed test active':'Campus speed test'}</summary>
    <div className="container-page space-y-3 pb-6">
      <p className="max-w-2xl leading-6 text-white/80">Test speed across the site on your campus connection. Starting opens the home page. This tab keeps up to 100 page measurements during the session. Nothing is transmitted by this test. Downloads contain rounded timings, page group, screen size category and your chosen region.</p>
      {error ? <p role="alert">Session storage is unavailable.</p> : samples ? <>
        <p className="max-w-2xl text-white/80">Open a page, reload it, interact, then switch tabs and return to finish a reading. Each measurement is grouped by the first page loaded. Use the same phone and connection when comparing deployments. Missing readings are excluded.</p>
        <table className="w-full max-w-lg text-left tabular-nums">
          <caption className="text-left font-semibold">Local 75th percentile</caption>
          <thead><tr><th>Metric</th><th>Count</th><th>p75</th><th>Target</th></tr></thead>
          <tbody>{summary.map(m=><tr key={m.name}>
            <th>{m.name}</th><td>{m.count}</td>
            <td>{m.p75===null?'—':m.p75+(m.unit==='ms'?' ms':'')}</td>
            <td>{m.target===null?'—':'≤ '+m.target+(m.unit==='ms'?' ms':'')}</td>
          </tr>)}</tbody>
        </table>
        {groups.map(group=><div key={group.label}>
          <h3 className="font-semibold capitalize">{group.label}</h3>
          <ul className="flex flex-wrap gap-x-4 tabular-nums">
            {group.metrics.map(m=><li key={m.name}>{m.name} p75 {m.p75===null?'—':m.p75+(m.unit==='ms'?' ms':'')} ({m.count})</li>)}
          </ul>
        </div>)}
        <div className="flex flex-wrap gap-4">
          <a className="py-3 underline" href={'data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify({summary,groups,samples}))} download="campus-speed.json">Download timings</a>
          <button className="py-3 underline" onClick={stop}>Stop and clear test</button>
        </div>
      </> : <div className="flex flex-wrap items-center gap-4">
        <label>Test region <select className="ml-1 min-h-11 rounded-lg bg-white px-3 text-black" value={region} onChange={e=>setRegion(e.target.value)}>
          {regions.map(r=><option key={r}>{r}</option>)}
        </select></label>
        <button className="min-h-11 rounded-lg border border-white/60 px-4" onClick={start}>Start local test</button>
      </div>}
    </div>
  </details>
}
