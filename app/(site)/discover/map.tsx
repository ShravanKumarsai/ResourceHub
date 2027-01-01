'use client'

import { MapPinned } from 'lucide-react'
import { useState } from 'react'
import { RouteLink as Link } from '@/components/ui/route-link'
import { NativeSelect } from '@/components/ui/native-select'

export type Pin = {id:string;name:string;latitude:number;longitude:number;city:string|null}

// Keep external map requests opt-in, including for visitors using low-data mode.
export function CampusExplorer({pins,origin,query,base}: {base:string;pins:Pin[];origin:string;query:string}) {
  const [open,setOpen]=useState(false)
  const [focus,setFocus]=useState(origin)
  const campus=pins.find(c=>c.id===focus) ?? pins[0]
  if (!campus) return null
  const {latitude:lat,longitude:lon}=campus
  const params=new URLSearchParams({
    bbox:[Math.max(-180,lon-0.05),Math.max(-90,lat-0.035),Math.min(180,lon+0.05),Math.min(90,lat+0.035)].join(','),
    layer:'mapnik',marker:[lat,lon].join(','),
  })
  const next=new URLSearchParams(query)
  next.set('from',campus.id)
  next.set('sort','distance')
  next.delete('page')
  return <details className="surface-panel px-4 text-sm" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer py-3.5 font-medium"><MapPinned aria-hidden className="mx-1 inline size-4 text-link"/> Campus map · Load OpenStreetMap ({pins.length})</summary>
    {open && <div className="grid gap-4 border-t border-line py-4 md:grid-cols-[minmax(12rem,1fr)_2fr]">
      <div className="min-w-0 space-y-3">
        <label className="grid min-w-0 gap-2 font-medium">Choose a campus
          <NativeSelect className="h-11 min-w-0" value={campus.id} onChange={event=>setFocus(event.target.value)}>
            {pins.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
          </NativeSelect>
        </label>
        <p className="text-ink-muted">{campus.city} · {lat.toFixed(4)}, {lon.toFixed(4)}</p>
        <div className="flex flex-wrap gap-x-4 font-medium text-link">
          <Link className="inline-flex min-h-11 items-center underline" href={'/universities/'+campus.id}>Campus profile</Link>
          <Link className="inline-flex min-h-11 items-center underline" href={base+'?'+next+'#results'}>Sort by distance from here</Link>
        </div>
      </div>
      <iframe key={campus.id} title={'Campus location · '+campus.name} referrerPolicy="no-referrer"
        className="h-72 w-full rounded-lg border border-line" loading="lazy"
        src={'https://www.openstreetmap.org/export/embed.html?'+params}/>
    </div>}
  </details>
}
