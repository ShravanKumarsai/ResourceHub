import { Badge } from '@/components/status-badge'
import { CalendarClock, Package, History, Wrench } from 'lucide-react'
import { JumpLinks, ToolWorkspace } from '@/components/app/tool-workspace'
import { notFound } from 'next/navigation'
import { RouteLink as Link } from '@/components/ui/route-link'
import { SectionCard, PageHeader } from '@/components/page-header'
import { WorkflowForm } from '@/components/app/workflow-form'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { NativeSelect } from '@/components/ui/native-select'
import { isUuid } from '@/lib/auth/access'
import { formatDateTime, formatINR } from '@/lib/format'
import { WorkshopPanels, SupplyReviews, ServiceForecast, type Workshop, type Review } from './workshop'
import { LabMap, type LabUnit } from './lab-map'
import { loadDesk, loadWorkshop, saveDesk } from './desk'

export const metadata = { title: 'Equipment service' }

type Listing = { id: string; name: string; campus: string; location: string; under_repair: boolean; retired_at?: string; retirement_reason?: string }
type Stock = { item: string; quantity: number; reorder_at: number; revision: number }
type Work = { report: string; cost_inr: number; reason: string; accepted_at: string }
type Passport = {
  name: string; location: string; manager: boolean; held: boolean; hours: number
  interval: number | null; tag?: string; condition?: string
  stock: Stock[] | null; history: Work[] | null; staff: { id: string; name: string }[] | null
  job: (Work & { id: string; status: string; opened_at: string; technician: string | null; due_at: string | null }) | null
}

export default async function Equipment({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id } = await searchParams
  if (id && !isUuid(id)) notFound()
  const unit = id ? await loadDesk<Passport>('service_desk', id) : null
  const [units, reviews, overview, workshop] = await Promise.all([
    !id ? loadDesk<Listing[]>('service_desk') : null,
    !id ? loadWorkshop<Review[]>('lab_reviews') : null,
    !id ? loadWorkshop<LabUnit[]>('lab_overview') : null,
    id && unit?.manager ? loadWorkshop<Workshop>('lab_read', id) : null,
  ])
  return <ToolWorkspace area="Lab operations" links={<>
      <Link href="/equipment" aria-current={id ? 'location' : 'page'}>All equipment</Link>
      {id && unit?.manager && <Link href={'/owner/lab?resource='+id}>Inspections</Link>}
      <Link href={id && unit?.manager ? '/training?id='+id : '/training'}>Training passport</Link>
    </>}>
    <PageHeader title={unit?.name ?? 'Equipment service'} description={unit?.location ?? 'Units you manage and work orders assigned to you.'}/>
    {!id && <SupplyReviews reviews={reviews}/>}
    {!!overview?.length && <LabMap units={overview}/>}
    {unit && id ? <Service id={id} unit={unit} workshop={workshop}/> : units ?
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {!units.length && <p>No assigned units or service orders.</p>}
        {units.map(r => <SectionCard key={r.id} actions={r.retired_at ? <Badge tone="completed">Retired</Badge> : r.under_repair ? <Badge tone="maintenance">Maintenance</Badge> : undefined} title={r.name} description={r.campus+' · '+r.location}>
          {r.retired_at ? <p>Retired {formatDateTime(r.retired_at)} · {r.retirement_reason}</p> :
            <Link className="inline-flex min-h-11 items-center font-medium text-link underline" href={'/equipment?id='+r.id}>
              {r.under_repair ? 'Maintenance · View order' : 'View equipment passport'}
            </Link>}
        </SectionCard>)}
      </div> : <p role="alert">Equipment unavailable. Check your assignment or campus access.</p>}
  </ToolWorkspace>
}

function Service({ id, unit, workshop }: { id: string; unit: Passport; workshop: Workshop | null }) {
  const save = (action: string) => saveDesk.bind(null, 'service_desk', id, action)
  const job = unit.job
  return <>
    {unit.manager && <JumpLinks sections={{interval:'Maintenance', stock:'Consumables', history:'History', ...(workshop ? {supplies:'Purchases', asset:'Lifecycle'} : {})}}/>}
    <section className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line lg:grid-cols-4" aria-label="Equipment passport">
      {[
        ['Asset tag', unit.tag || 'Unassigned'],
        ['Service status', unit.held ? 'On hold' : 'No repair hold'],
        ['Last inspection', unit.condition || 'No confirmed return'],
        ['Since service', unit.hours+' h'+(unit.interval ? ' / '+unit.interval+' h' : '')],
      ].map(([label, value]) => <div key={label} className="bg-white p-4">
        <span className="text-sm text-ink-muted">{label}</span><strong className="mt-1 block text-base tracking-tight tabular-nums sm:text-xl">{label === 'Service status' && unit.held ? <Badge tone="maintenance">{value}</Badge> : value}</strong>
      </div>)}
    </section>
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <SectionCard icon={<Wrench />} title={job ? 'Service order' : 'Start maintenance'} bodyClassName="space-y-4 text-sm">
        {job ? <>
          <p>{formatDateTime(job.opened_at)} · {job.status}</p>
          <p className="font-medium">{job.reason}</p>
          {job.due_at && <p className="flex flex-wrap items-center gap-2">
            {job.status === 'open' && Date.parse(job.due_at) < Date.now() && <Badge tone="rejected">Overdue</Badge>}
            Report due {formatDateTime(job.due_at)}
          </p>}
          {unit.manager && job.technician && job.status === 'open' && <WorkflowForm action={save('lab_deadline')} label="Set report deadline">
            <input type="hidden" name="job" value={job.id}/>
            <input type="hidden" name="technician" value={job.technician}/>
            <input type="hidden" name="previous" value={job.due_at ?? ''}/>
            <label>Due within one year (IST)<Input type="datetime-local" name="until" required/></label>
          </WorkflowForm>}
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
              {job.technician && <p>Reassigning clears the current deadline and report and requests a fresh inspection.</p>}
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
        <SectionCard icon={<CalendarClock />} id="interval" title="Preventive maintenance" description="Confirmed usage automatically pauses bookings when service is due.">
          {workshop && <ServiceForecast data={workshop} id={id}/>}
          <WorkflowForm action={save('interval')} label="Save interval">
            <label>Service every (hours)<Input name="hours" type="number" required min={1} max={100000} defaultValue={unit.interval ?? ''}/></label>
            {unit.interval && <progress aria-label="Service interval used" className="w-full accent-orange-500" value={Math.min(unit.hours,unit.interval)} max={unit.interval}/>}
          </WorkflowForm>
        </SectionCard>
        <SectionCard icon={<Package />} id="stock" title="Consumables" bodyClassName="space-y-4">
          {unit.stock?.map(s => <StockForm key={s.item+s.revision} id={id} stock={s}/>)}
          <StockForm id={id}/>
        </SectionCard>
        <SectionCard icon={<History />} id="history" title="Service history" bodyClassName="space-y-4 text-sm">
          {unit.history?.map(h => <div key={h.accepted_at}>
            <strong>{formatDateTime(h.accepted_at)} · {formatINR(h.cost_inr)}</strong>
            <p>{h.reason}</p><p>{h.report}</p>
          </div>) ?? <p>No completed work orders.</p>}
        </SectionCard>
        {workshop ? <WorkshopPanels id={id} data={workshop} items={unit.stock?.map(s => s.item) ?? []}/>
          : <p role="alert">Supply requests and lifecycle details are unavailable. Reload to try again.</p>}
        <details className="surface-panel p-5">
          <summary className="cursor-pointer font-semibold text-status-rejected">Retire equipment</summary>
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
    {stock && stock.quantity <= stock.reorder_at && <p className="rounded-lg bg-status-pending-bg px-3 py-2 font-semibold text-status-pending">Reorder {stock.item}</p>}
    <label>Item<Input name="item" required maxLength={80} readOnly={!!stock} defaultValue={stock?.item}/></label>
    <div className="grid grid-cols-2 gap-3">
      <label>On hand<Input name="quantity" type="number" min={0} max={1000000} required defaultValue={stock?.quantity}/></label>
      <label>Reorder at<Input name="minimum" type="number" min={0} max={1000000} required defaultValue={stock?.reorder_at}/></label>
    </div>
  </WorkflowForm>
}
