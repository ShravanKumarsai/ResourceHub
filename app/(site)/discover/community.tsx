import { Bookmark, Bell, Star, NotebookPen } from 'lucide-react'
import { WorkflowForm } from '@/components/app/workflow-form'
import { RouteLink as Link } from '@/components/ui/route-link'
import { NativeSelect } from '@/components/ui/native-select'
import { Input } from '@/components/ui/input'
import { updateDiscovery } from './actions'

export type Community = {
  authenticated: boolean
  saved: {id:string;label:string;filters:string}[]
  requested: {id:string;label:string;campus:string}[]
  demand: {campus:string;label:string;count:number}[]
}

export function SearchTools({data, members, params, query, base}: {
  base:string
  data:Community; members:{id:string;name:string}[]; params:string; query:string
}) {
  if (!data.authenticated) return <p className="text-sm text-ink-muted"><Link href="/login" className="font-medium text-link underline">Sign in</Link> to check openings, save searches and rate past sessions.</p>
  return <div className="grid gap-3 text-sm md:grid-cols-2">
    <details className="surface-panel self-start px-4">
      <summary className="cursor-pointer py-3.5 font-semibold"><Bookmark aria-hidden className="mx-1 inline size-4 text-link"/> Saved searches ({data.saved.length})</summary>
      <div className="space-y-4 border-t border-line py-4">
        <WorkflowForm label="Save search" action={updateDiscovery.bind(null,'save',params)}>
          <label>Search name<Input name="label" maxLength={70} placeholder="Materials testing" required/></label>
          <p className="text-ink-muted">Saves filters, including your starting campus and duration. Reopen a search to check current openings.</p>
        </WorkflowForm>
        {data.saved.map(s=><div key={s.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2">
          <Link className="inline-flex min-h-11 items-center text-link underline" href={base+'?'+new URLSearchParams(s.filters)}> {s.label}</Link>
          <WorkflowForm label="Remove" action={updateDiscovery.bind(null,'remove',s.id)} danger/>
        </div>)}
      </div>
    </details>
    {(members.length>0 || data.requested.length>0 || data.demand.length>0) && <details className="surface-panel self-start px-4">
      <summary className="cursor-pointer py-3.5 font-semibold"><NotebookPen aria-hidden className="mx-1 inline size-4 text-link"/> Request an unlisted instrument</summary>
      <div className="space-y-4 border-t border-line py-4">
        {members.length>0 && <WorkflowForm label="Send request" action={updateDiscovery.bind(null,'request','')}>
          <label>Campus<NativeSelect name="campus">{members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</NativeSelect></label>
          <label>Instrument<Input name="label" minLength={3} maxLength={140} defaultValue={query} required/></label>
          <p className="text-ink-muted">Your campus sees demand by instrument. Omit personal or confidential details. This does not reserve equipment.</p>
        </WorkflowForm>}
        {data.requested.map(r=><div key={r.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2">
          <span>{r.label} · {r.campus}</span>
          <WorkflowForm label="Withdraw" action={updateDiscovery.bind(null,'withdraw',r.id)} danger/>
        </div>)}
        {!!data.demand.length && <div><h2 className="font-semibold">Campus demand · top 40</h2>
          {data.demand.map((d,i)=><p key={i}>{d.campus} · {d.label} · {d.count}</p>)}</div>}
      </div>
    </details>}
  </div>
}

export function BorrowerTools({id,canRate,canWatch,day,minutes,start,until}:{
  id:string;canRate:boolean;canWatch:boolean;day:string;minutes:number;start:string;until:string
}){
  return <>
    {canWatch && <details className="border-t border-line">
      <summary className="cursor-pointer py-3 font-medium"><Bell aria-hidden className="mr-1 inline size-4"/> Watch this date</summary>
      <WorkflowForm label="Notify me" action={updateDiscovery.bind(null,'watch',id)}>
        <p>Get a one-time alert if a {minutes}-minute opening becomes available on {day} (IST). No slot is held.</p>
        <input type="hidden" name="day" value={day}/><input type="hidden" name="minutes" value={minutes}/>
        <input type="hidden" name="start" value={start}/><input type="hidden" name="until" value={until}/>
        <label>Alert name<Input name="label" required maxLength={70}/></label>
      </WorkflowForm>
    </details>}
    {canRate && <details className="border-t border-line">
      <summary className="cursor-pointer py-3 font-medium"><Star aria-hidden className="mr-1 inline size-4"/> Rate your session</summary>
      <WorkflowForm label="Save rating" action={updateDiscovery.bind(null,'rate',id)}>
        <label>Equipment rating<NativeSelect name="stars" defaultValue="" required><option value="" disabled>Select a rating</option>
          {[5,4,3,2,1].map(n=><option key={n} value={n}>{n} / 5</option>)}</NativeSelect></label>
        <p>Replaces your previous rating. The average appears after three verified borrowers rate this listing.</p>
      </WorkflowForm>
    </details>}
  </>
}
