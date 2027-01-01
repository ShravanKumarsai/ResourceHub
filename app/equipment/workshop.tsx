import { randomUUID } from 'node:crypto'
import { Boxes, ChartNoAxesCombined, ClipboardCheck } from 'lucide-react'
import { SectionCard } from '@/components/page-header'
import { RouteLink as Link } from '@/components/ui/route-link'
import { Badge } from '@/components/status-badge'
import { WorkflowForm } from '@/components/app/workflow-form'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { formatDateTime, formatDate, formatINR, indiaDate } from '@/lib/format'
import { saveDesk } from './desk'

type Purchase = {
  id: string; item: string; units: number; estimate: number; requested_at: string
  paid?: number | null; state: 'requested' | 'approved' | 'received' | 'cancelled' | 'declined'
}
export type Review = Purchase & { resource_id: string; name: string; campus: string }
export type Workshop = {
  asset: { acquisition: number | null; floor_name: string | null; grid_ref: string | null; revision: number } | null
  service: number; supplies: number; total: number; recent: number; remaining: number | null
  forecast: string | null; due: string | null; purchases: Purchase[]
}

export function ServiceForecast({ data, id }: { data: Workshop; id: string }) {
  return <div className="mb-4 space-y-1 rounded-lg bg-canvas p-4 text-sm">
    <p className="font-semibold">{data.remaining === null ? 'No service interval yet' : data.remaining + ' hours left before service'}</p>
    <p>{data.forecast ? 'Estimated service date · ' + formatDate(data.forecast) : data.remaining === null ? 'Choose a service interval to see a forecast.' : !data.recent ? 'Waiting for confirmed loan hours.' : 'No estimate within ten years.'}</p>
    <p className="text-xs leading-5 text-ink-muted">Based on {data.recent} confirmed loan hours in the last 30 days. Only confirmed use advances the meter.</p>
    <Link href={'/owner/lab?resource=' + id} className="inline-flex min-h-11 items-center text-link underline">
      {data.due ? (data.due < indiaDate() ? 'Clearance expired ' : 'Cleared through ') + formatDate(data.due) : 'Set a calibration date'}
    </Link>
  </div>
}

function PurchaseLine({ row }: { row: Purchase }) {
  const tones = { requested: 'pending', approved: 'info', received: 'approved', cancelled: 'completed', declined: 'rejected' } as const
  return <div className="space-y-1">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <strong>{row.units} × {row.item}</strong>
      <Badge tone={tones[row.state]} className="capitalize">{row.state}</Badge>
    </div>
    <p>{row.paid == null ? 'Maximum ' + formatINR(row.estimate) : 'Paid ' + formatINR(row.paid)}</p>
    <p className="text-xs text-ink-muted">Requested {formatDateTime(row.requested_at)}</p>
  </div>
}

export function SupplyReviews({ reviews }: { reviews: Review[] | null }) {
  if (!reviews) return <p role="alert">Supply review queue unavailable. Reload to retry.</p>
  if (!reviews.length) return null
  return <SectionCard id="reviews" icon={<ClipboardCheck />} title="Supply approvals"
    description="Approval sets a spending limit. Purchase externally and record actual receipt separately. Two-step verification is required.">
    <ul className="grid gap-4 text-sm lg:grid-cols-2">
      {reviews.map(row => <li key={row.id} className="space-y-3 rounded-lg border border-line p-4">
        <p className="text-ink-muted">{row.name} · {row.campus}</p>
        <PurchaseLine row={row}/>
        <div className="flex flex-wrap gap-2">
          {(['approve','decline'] as const).map(op => <WorkflowForm key={op} action={saveDesk.bind(null,'service_desk',row.resource_id,'lab_'+op)}
            danger={op==='decline'} label={op === 'approve' ? 'Approve purchase' : 'Decline'}>
            <input type="hidden" name="purchase" value={row.id}/>
          </WorkflowForm>)}
        </div>
      </li>)}
    </ul>
    {reviews.length === 50 && <p>Showing the oldest 50 requests. Refresh after decisions for more.</p>}
  </SectionCard>
}

export function WorkshopPanels({ id, data, items }: { id: string; data: Workshop; items: string[] }) {
  const save = (op: string) => saveDesk.bind(null, 'service_desk', id, 'lab_' + op)
  const { asset } = data
  const active = data.purchases.filter(p => p.state === 'requested' || p.state === 'approved')
  const available = items.filter(item => !active.some(row => row.item === item))
  const history = data.purchases.filter(p => !active.includes(p))
  return <>
    <SectionCard icon={<Boxes/>} id="supplies" title="Supply purchases" bodyClassName="space-y-4 text-sm"
      description="Ask an independent campus administrator to approve a purchase. No order or payment is sent.">
      {!available.length ? <p>{items.length ? 'All supplies have an open request.' : 'Add a consumable above to request a purchase.'}</p> :
        <WorkflowForm action={save('request')} label="Request purchase">
          <input type="hidden" name="key" value={randomUUID()}/>
          <label>Consumable<NativeSelect name="item" required>{available.map(item => <option key={item}>{item}</option>)}</NativeSelect></label>
          <div className="grid grid-cols-2 gap-3">
            <label>Units<Input type="number" name="units" required min={1} max={1000000}/></label>
            <label>Total limit (₹)<Input type="number" name="estimate" required min={0} step="0.01" max={9999999999.99}/></label>
          </div>
        </WorkflowForm>}
      {active.map(row => <div key={row.id} className="space-y-3 border-t border-line pt-4">
        <PurchaseLine row={row}/>
        {row.state === 'approved' && <WorkflowForm action={save('receive')} label="Receive and update stock">
          <input type="hidden" name="purchase" value={row.id}/>
          <label>Total paid (₹)<Input type="number" name="paid" required min={0} max={row.estimate} step="0.01"/></label>
          <label className="grid-cols-[auto_1fr] items-center"><input type="checkbox" name="confirm" value="yes" required/>I received all {row.units} units. Add them to the current count.</label>
        </WorkflowForm>}
        <details><summary className="cursor-pointer py-3 text-status-rejected">Cancel this request</summary>
          <WorkflowForm action={save('cancel')} label="Confirm cancellation" danger>
            <input type="hidden" name="purchase" value={row.id}/>
            <p>This closes the request without adding stock.</p>
          </WorkflowForm>
        </details>
      </div>)}
      {history.length > 0 && <details><summary className="cursor-pointer py-3 font-semibold text-link">Last 10 closed requests</summary>
        <ul className="divide-y divide-line">{history.map(row => <li className="py-3" key={row.id}><PurchaseLine row={row}/></li>)}</ul>
      </details>}
    </SectionCard>
    <SectionCard id="asset" title="Lifecycle and location" icon={<ChartNoAxesCombined/>} bodyClassName="space-y-4 text-sm">
      <dl className="rounded-lg bg-navy p-4 text-white">
        {[
          ['Acquisition', asset?.acquisition == null ? 'Unknown' : formatINR(asset.acquisition)],
          ['Accepted service', formatINR(data.service)], ['Received supplies', formatINR(data.supplies)],
          ['Recorded cost', formatINR(data.total)],
        ].map(([label, value]) => <div key={label} className="flex flex-wrap justify-between gap-2 py-1 last:mt-2 last:border-t last:border-white/20 last:pt-3 last:font-semibold last:text-emphasis">
          <dt>{label}</dt><dd className="tabular-nums">{value}</dd>
        </div>)}
      </dl>
      <p className="text-ink-muted">Includes only costs recorded here. Exclude separately purchased supplies from the service report to avoid counting them twice.</p>
      <WorkflowForm key={asset?.revision ?? 0} action={save('asset')} label="Save asset details">
        <input type="hidden" name="revision" value={asset?.revision ?? 0}/>
        <label>Acquisition price (₹)<Input name="acquisition" type="number" min={0} step="0.01" max={9999999999.99} defaultValue={asset?.acquisition ?? ''} placeholder="Optional"/></label>
        <p>Use a shared room or floor name and a square from A1 to F6, or leave both blank.</p>
        <label>Floor or room<Input name="floor" maxLength={80} defaultValue={asset?.floor_name ?? ''} placeholder="Optics lab · Floor 2"/></label>
        <label>Grid square<Input name="cell" pattern="[A-Fa-f][1-6]" maxLength={2} defaultValue={asset?.grid_ref ?? ''} placeholder="B3"/></label>
      </WorkflowForm>
      <Link className="inline-flex min-h-11 items-center text-link underline" href="/equipment#map">Open floor plans</Link>
    </SectionCard>
  </>
}
