'use client'

import { RouteLink as Link } from '@/components/ui/route-link'
import { CollectionShift } from '@/components/app/collection-desk'
import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { QRCodeSVG } from 'qrcode.react'
import { QrCode, ShieldCheck, Wrench } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { createClient } from '@/lib/supabase/client'
import type { Json } from '@/lib/supabase/database.types'

export type Operations = {
  mandatory?: boolean
  manager: boolean
  required: boolean
  ready: boolean
  status: string | null
  until: string | null
  tag?: string
  reviews?: {id:string; name:string; status:string; until:string|null}[]
  windows?: {id:string; starts_at:string; ends_at:string; note:string}[]
}

export function EquipmentLabel({ id, name }: { id:string; name:string }) {
  const [url,setUrl] = useState('')
  return <div className="print-label">
    <Button type="button" variant="outline" className="print:hidden" aria-expanded={!!url}
      onClick={()=>setUrl(url ? '' : new URL('/resources/'+id, location.origin).href)}>
      <QrCode aria-hidden /> {url ? 'Close label' : 'QR label'}
    </Button>
    {url && <div className="mt-3 grid justify-items-center gap-2 rounded-xl border border-line bg-white p-4 text-center">
      <QRCodeSVG value={url} size={176} marginSize={4} level="M" title={'Open '+name} />
      <strong>{name}</strong><p className="text-sm">Scan for booking, collection and returns</p>
      <a href={url} className="text-xs break-all underline">{url}</a>
      <Button type="button" onClick={()=>window.print()} className="print:hidden">Print label</Button>
    </div>}
  </div>
}

function when(value:string) {
  return new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}).format(new Date(value)) + ' IST'
}

export function AssetOperations({id,initial,owner=false}:{id:string;initial:Operations;owner?:boolean}){
  const [data,setData]=useState(initial)
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const router=useRouter()
  async function send(action:string,payload:Json={}) {
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      const {data:result,error}=await createClient().rpc('equipment_operations',{p_id:id,p_action:action,p_payload:payload})
      if (error || !result) {
        setMessage(error?.message.includes('latest safety quiz') ? 'The student must acknowledge the latest procedure and pass its quiz in Training before verification.' :
          error?.message.startsWith('This overlaps') ? 'This overlaps an approved booking or another maintenance window.' :
          action==='request' ? 'Could not submit. After a declined review, allow one hour before trying again.' : 'Could not save. Check the dates and your access, then try again.')
        return
      }
      setData(result as Operations)
      setMessage(action==='request'?'Review requested. Check back here for a decision.':'Saved.')
      router.refresh()
    } catch {setMessage('Connection failed. Check your connection and try again.')}
    finally { setBusy(false) }
  }
  function submit(event:FormEvent<HTMLFormElement>,action:string,member?:string){
    event.preventDefault()
    const form=new FormData(event.currentTarget)
    const field=(key:string)=>String(form.get(key)??'')
    if(action==='rules') return void send(action,{tag:field('tag'),review:!!data.mandatory || form.has('review')})
    if(action==='verify' && member) return void send(action,{member,until:new Date(field('until') + '+05:30').toISOString()})
    const start=new Date(field('start') + '+05:30'), end=new Date(field('end') + '+05:30')
    if(!(start<end) || end.getTime()<=Date.now()) return setMessage('Choose a future end time after the start.')
    void send(action,{start:start.toISOString(),end:end.toISOString(),note:field('note')})
  }
  const feedback=<p role="status" className="text-sm font-medium text-teal">{busy?'Saving…':message}</p>
  if(!owner) return <section id="training" className="surface-panel space-y-3 p-5 text-sm">
    <h2 className="flex items-center gap-2 text-base font-semibold"><ShieldCheck aria-hidden className="size-5 text-teal"/>Training clearance</h2>
    {!data.ready ? <p>Approval and collection require verified training. The manager must publish the safety and training requirements first.</p>
      : data.manager ? <p>Managers cannot verify their own training.</p>
      : data.status==='pending' ? <p>Your training review is pending. Return here after the manager verifies your training.</p>
      : data.status==='verified' && data.until ? <p>Verified through <time suppressHydrationWarning>{when(data.until)}</time>. Your session must end before clearance expires.</p>
      : <><p>{data.status==='declined'?'Review declined. Contact the manager before reapplying. ':data.status==='expired'?'Clearance expired. ':''}Complete the listed training and ask the manager to verify your record before approval or collection.</p>
        <Button disabled={busy} onClick={()=>send('request')}>Request training review</Button></>}
    {feedback}
  </section>
  return <details className="surface-panel mb-5 p-5" id="equipment-controls" open={!!data.required || undefined}>
    <summary className="cursor-pointer font-semibold">Equipment label, training &amp; maintenance</summary>
    <div className="mt-3 flex flex-wrap gap-x-5 text-sm font-medium text-link underline">
      <Link className="inline-flex min-h-11 items-center" href={'/equipment?id='+id}>Equipment passport and service</Link>
      <Link className="inline-flex min-h-11 items-center" href={'/training?id='+id}>Safety procedures and assessments</Link>
    </div>
    <div className="mt-5 grid gap-6 text-sm lg:grid-cols-2">
      <section className="space-y-4">
        <h2 className="flex items-center gap-2 font-semibold"><ShieldCheck aria-hidden size={18}/>Asset controls</h2>
        <form onSubmit={e=>submit(e,'rules')} className="grid gap-3">
          <label>Internal asset tag<Input name="tag" maxLength={80} defaultValue={data.tag??''}/></label>
          <label className="flex items-center gap-2"><input name="review" type="checkbox" disabled={data.mandatory} key={String(data.required)} defaultChecked={data.required}/>Require manager-verified training</label>
          <p>Hydraulic machines and presses always require review. Add training and safety instructions below before approving anyone.</p>
          <Button type="submit" disabled={busy} className="justify-self-start">Save controls</Button>
        </form>
        <CollectionShift id={id} />
        <h3 className="font-semibold">Training reviews</h3>
        <p>Check the student’s name and membership ID against the institution’s training records. Only verify completed training. Expiry must be within two years.</p>
        {!data.reviews?.length && <p className="text-ink-muted">No reviews yet.</p>}
        {data.reviews?.map(r=><form key={r.id} onSubmit={e=>submit(e,'verify',r.id)} className="panel-muted grid gap-2 p-3">
          <strong>{r.name || 'Student'} · {r.status}</strong>
          <small className="break-all">Membership {r.id}</small>
          {r.until && <p suppressHydrationWarning>Valid until {when(r.until)}</p>}
          <label>Expiry (IST)<Input type="datetime-local" required name="until"/></label>
          <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy||!data.ready}>Verify training</Button>
            <Button type="button" disabled={busy} variant="outline" onClick={()=>send('decline',{member:r.id})}>{r.status==='verified'?'Revoke':'Decline'}</Button></div>
        </form>)}
      </section>
      <section className="min-w-0 space-y-4">
        <h2 className="flex items-center gap-2 font-semibold"><Wrench size={18} aria-hidden/>Maintenance</h2>
        <p>Use IST for planned servicing. Resolve existing reservations before scheduling. For damage with no known repair date, start maintenance from the confirmed return in Handover.</p>
        <form className="grid min-w-0 gap-3" onSubmit={e=>submit(e,'schedule')}>
          <label>Start (IST)<Input type="datetime-local" name="start" required/></label>
          <label>End (IST)<Input type="datetime-local" name="end" required/></label>
          <label>Private service note<Input name="note" required maxLength={300}/></label>
          <Button type="submit" disabled={busy} className="justify-self-start">Schedule maintenance</Button>
        </form>
        {data.windows?.map(w=><div className="panel-muted space-y-2 p-3" key={w.id}><p suppressHydrationWarning>{when(w.starts_at)} – {when(w.ends_at)}</p>
          <p className="break-words">{w.note}</p>
          <Button disabled={busy} variant="outline" onClick={()=>send('cancel',{window:w.id})}>Cancel maintenance</Button></div>)}
      </section>
    </div>
    {feedback}
  </details>
}
