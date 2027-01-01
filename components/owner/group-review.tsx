'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { approveSimpleRequests } from '@/app/bookings/actions'
import type { QueueBooking } from '@/app/bookings/workspace'
import { ConfirmAction } from '@/components/app/confirm-action'
import { formatDateTime } from '@/lib/format'

export function GroupReview({rows,disabled,onChange,refresh}:{
  rows:QueueBooking[]; disabled:boolean; onChange:(active:boolean)=>void;refresh:()=>void
}) {
  const [selected,setSelected] = useState<string[]>([])
  const chosen = rows.filter(r=>selected.includes(r.id))
  if (rows.length<2) return null
  async function approve(){
    if (disabled || chosen.length<2 || chosen.length>5) return
    onChange(true)
    try {
      const ok = await approveSimpleRequests(chosen.map(r=>({id:r.id,version:r.updatedAt})))
      if (ok) toast.success(chosen.length+' sessions approved')
      else toast.error('Approval could not be confirmed. Refresh and check each request.')
    } catch { toast.error('Connection interrupted. Check the decision history before retrying.') }
    finally { setSelected([]); onChange(false); refresh() }
  }
  return <details className="surface-panel p-4 text-sm">
    <summary className="cursor-pointer py-2 font-semibold">Review eligible requests together ({rows.length})</summary>
    <p>Choose two to five free student sessions without conflicts or mandatory training. The entire selection must still qualify when you approve.</p>
    {rows.map(r=><label className="my-2 flex min-h-12 cursor-pointer items-center gap-3 border-t border-line py-3" key={r.id}>
      <input type="checkbox" className="size-5 shrink-0" checked={selected.includes(r.id)} disabled={disabled || (chosen.length>=5 && !selected.includes(r.id))}
        onChange={e=>setSelected(e.target.checked?[...selected,r.id]:selected.filter(id=>r.id!==id))}/>
      <span className="wrap-anywhere"><strong>{r.resourceName} · {r.requesterName}</strong><br/>{formatDateTime(r.startsAt)} – {r.end} IST<br/>{r.purpose}</span>
    </label>)}
    <ConfirmAction title="Approve these sessions?" description={chosen.map(r=>r.resourceName+' · '+formatDateTime(r.startsAt)).join(' / ')}
      disabled={disabled || chosen.length<2} action="approve" onConfirm={()=>void approve()}>Approve selected ({chosen.length})</ConfirmAction>
  </details>
}
