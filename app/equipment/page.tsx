import { notFound } from 'next/navigation'
import { RouteLink as Link } from '@/components/ui/route-link'
import { SectionCard, PageHeader } from '@/components/page-header'
import { WorkflowForm } from '@/components/app/workflow-form'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { NativeSelect } from '@/components/ui/native-select'
import { isUuid } from '@/lib/auth/access'
import { formatDateTime, formatINR } from '@/lib/format'
import { loadDesk, saveDesk } from './desk'

export const metadata = { title: 'Equipment service' }

type Listing = { id: string; name: string; campus: string; location: string; under_repair: boolean; retired_at?: string; retirement_reason?: string }
type Stock = { item: string; quantity: number; reorder_at: number; revision: number }
type Work = { report: string; cost_inr: number; reason: string; accepted_at: string }
type Passport = {
  name: string; location: string; manager: boolean; held: boolean; hours: number
  interval: number | null; tag?: string; condition?: string
  stock: Stock[] | null; history: Work[] | null; staff: { id: string; name: string }[] | null
  job: (Work & { id: string; status: string; opened_at: string; technician: string | null }) | null
}

export default async function Equipment({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id } = await searchParams
  if (id && !isUuid(id)) notFound()
  const unit = id ? await loadDesk<Passport>('service_desk', id) : null
  const units = !id ? await loadDesk<Listing[]>('service_desk') : null
  return <main id="main" className="container-page min-h-screen space-y-6 py-8 wrap-anywhere">
    <nav className="flex flex-wrap gap-x-5 text-sm font-semibold text-link [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center">
      <Link href="/auth/status">Workspaces</Link><Link href="/equipment">All equipment</Link>
      {id && unit?.manager && <Link href={'/owner/lab?resource='+id}>Inspections</Link>}
    </nav>
    <PageHeader title={unit?.name ?? 'Equipment service'} description={unit?.location ?? 'Units you manage and work orders assigned to you.'}/>
    {unit && id ? <Service id={id} unit={unit}/> : units ?
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {!units.length && <p>No assigned units or service orders.</p>}
        {units.map(r => <SectionCard key={r.id} title={r.name} description={r.campus+' · '+r.location}>
          {r.retired_at ? <p>Retired {formatDateTime(r.retired_at)} · {r.retirement_reason}</p> :
            <Link className="inline-flex min-h-11 items-center font-medium text-link underline" href={'/equipment?id='+r.id}>
              {r.under_repair ? 'Maintenance · View order' : 'View equipment passport'}
            </Link>}
        </SectionCard>)}
      </div> : <p role="alert">Equipment unavailable. Check your assignment or campus access.</p>}
  </main>
}

function Service({ id, unit }: { id: string; unit: Passport }) {
  const save = (action: string) => saveDesk.bind(null, 'service_desk', id, action)
  const job = unit.job
  return <>
    <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Equipment passport">
      {[
        ['Asset tag', unit.tag || 'Unassigned'],
        ['Service status', unit.held ? 'On hold' : 'No repair hold'],
        ['Last inspection', unit.condition || 'No confirmed return'],
        ['Since service', unit.hours+' h'+(unit.interval ? ' / '+unit.interval+' h' : '')],
      ].map(([label, value]) => <div key={label} className="surface-panel p-4">
        <span className="text-sm text-ink-muted">{label}</span><strong className="block text-xl">{value}</strong>
      </div>)}
    </section>
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <SectionCard title={job ? 'Service order' : 'Start maintenance'} bodyClassName="space-y-4 text-sm">
        {job ? <>
          <p>{formatDateTime(job.opened_at)} · {job.status}</p>
          <p className="font-medium">{job.reason}</p>
          {job.status === 'submitted' && <p>{job.report} · {formatINR(job.cost_inr)}</p>}
          {unit.manager ? <>
            {job.status === 'submitted' && <WorkflowForm action={save('accept')} label="Accept service">
              <input type="hidden" name="job" value={job.id}/>
              <input type="hidden" name="technician" value={job.technician ?? ''}/>
              <input type="hidden" name="report" value={job.report}/>
              <input type="hidden" name="cost" value={job.cost_inr}/>
              <label><input type="checkbox" name="confirm" value="yes" required/>I checked the work and verified safe operation. Other repair holds still apply.</label>
            </WorkflowForm>}
            {unit.staff?.length ? <WorkflowForm action={save('assign')} label={job.technician ? 'Reassign work' : 'Assign technician'}>
              <input type="hidden" name="job" value={job.id}/>
              <label>Technician<NativeSelect name="technician" required defaultValue={job.technician ?? ''}>
                <option value="">Choose staff</option>
                {unit.staff.map(s => <option key={s.id} value={s.id}>{s.name} · {s.id.slice(0,6)}</option>)}
              </NativeSelect></label>
              {job.technician && <p>Reassigning clears the current report and requests a fresh inspection.</p>}
            </WorkflowForm> : <p>Ask a campus administrator to confirm another active staff member.</p>}
          </> : job.status === 'open' && <WorkflowForm action={save('submit')} label="Send for review">
            <input type="hidden" name="job" value={job.id}/>
            <label>Service and safety checks<Textarea name="note" required minLength={8} maxLength={500}/></label>
            <label>Total cost (₹)<Input name="cost" type="number" step="0.01" min={0} max={9999999999.99} required/></label>
          </WorkflowForm>}
        </> : unit.manager && <WorkflowForm action={save('open')} label="Pause bookings" danger>
          <label>Reason for service<Textarea name="note" required minLength={8} maxLength={500}/></label>
          <p>Pauses bookings and alerts affected borrowers. Another staff member must complete the service report.</p>
        </WorkflowForm>}
      </SectionCard>
      {unit.manager && <>
        <SectionCard title="Preventive maintenance" description="Confirmed usage automatically pauses bookings when service is due.">
          <WorkflowForm action={save('interval')} label="Save interval">
            <label>Service every (hours)<Input name="hours" type="number" required min={1} max={100000} defaultValue={unit.interval ?? ''}/></label>
            {unit.interval && <progress aria-label="Service interval used" className="w-full accent-orange-500" value={Math.min(unit.hours,unit.interval)} max={unit.interval}/>}
          </WorkflowForm>
        </SectionCard>
        <SectionCard title="Consumables" bodyClassName="space-y-4">
          {unit.stock?.map(s => <StockForm key={s.item+s.revision} id={id} stock={s}/>)}
          <StockForm id={id}/>
        </SectionCard>
        <SectionCard title="Service history" bodyClassName="space-y-4 text-sm">
          {unit.history?.map(h => <div key={h.accepted_at}>
            <strong>{formatDateTime(h.accepted_at)} · {formatINR(h.cost_inr)}</strong>
            <p>{h.reason}</p><p>{h.report}</p>
          </div>) ?? <p>No completed work orders.</p>}
        </SectionCard>
        <details className="surface-panel p-5">
          <summary className="cursor-pointer font-semibold">Retire equipment</summary>
          <p className="my-3 text-sm">Permanently archive this unit after resolving all bookings and holds. Its service history stays on file.</p>
          <WorkflowForm action={save('retire')} label="Retire permanently" danger>
            <label>Reason<Textarea name="note" required minLength={8} maxLength={500}/></label>
            <label>Type the equipment name to confirm<Input name="confirm" required autoComplete="off"/></label>
          </WorkflowForm>
        </details>
      </>}
    </div>
  </>
}

function StockForm({ id, stock }: { id: string; stock?: Stock }) {
  return <WorkflowForm action={saveDesk.bind(null, 'service_desk', id, 'stock')} label={stock ? 'Update count' : 'Add consumable'}>
    <input type="hidden" name="revision" value={stock?.revision ?? 0}/>
    {stock && stock.quantity <= stock.reorder_at && <p className="font-semibold text-status-pending">Reorder {stock.item}</p>}
    <label>Item<Input name="item" required maxLength={80} readOnly={!!stock} defaultValue={stock?.item}/></label>
    <div className="grid grid-cols-2 gap-3">
      <label>On hand<Input name="quantity" type="number" min={0} max={1000000} required defaultValue={stock?.quantity}/></label>
      <label>Reorder at<Input name="minimum" type="number" min={0} max={1000000} required defaultValue={stock?.reorder_at}/></label>
    </div>
  </WorkflowForm>
}
