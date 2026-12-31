import { RouteLink as Link } from '@/components/ui/route-link'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { NativeSelect } from '@/components/ui/native-select'
import { WorkflowForm } from '@/components/app/workflow-form'
import { SectionCard } from '@/components/page-header'
import { formatINR, formatDate, formatDateTime, indiaDate } from '@/lib/format'
import { Workspace } from './workspace'
import { saveSafety } from './actions'

export const metadata = { title: 'Equipment & service' }
type Order = {
  id: string
  task: string
  created_at: string
  name: string
  mine: boolean
  report?: string
  amount: number | null
  reviewed_at?: string
  cleared: boolean | null
}
type Equipment = {
  owner: boolean
  admin: boolean
  tech: boolean
  name: string
  archived: boolean
  condition?: string
  incidents: number
  inspection?: string
  repair: boolean
  due: boolean
  hours: number
  since: number
  passport?: {
    purchased?: string
    warranty?: string
    price?: number
    interval_hours?: number
    retirement?: string
    retired_at?: string
    serviced?: string
  }
  technicians: { id: string; name: string }[]
  orders: Order[]
  stock: { label: string; quantity: number; minimum: number; updated_at: string }[]
}

export default async function EquipmentPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  return <Workspace area="equipment" id={(await searchParams).id} details={detail} />
}

function detail(d: Equipment, id: string) {
  const save = (action: string) => saveSafety.bind(null, id, action)
  const p = d.passport
  const staff = d.owner || d.admin
  const status = d.archived
    ? 'Archived'
    : d.repair
      ? 'Under repair'
      : d.due
        ? 'Service due'
        : d.inspection && d.inspection < indiaDate()
          ? 'Inspection overdue'
          : 'No service hold recorded'
  return (
    <>
      <div className="grid gap-4 rounded-xl bg-navy p-5 text-white sm:grid-cols-2 lg:grid-cols-4">
        {Object.entries({
          'Service status': status,
          'Last verified return': d.condition?.replace('_', ' ') || 'No record',
          'Open incidents': d.incidents,
          'Recorded use': d.hours + ' h',
        }).map(([label, value]) => (
          <div key={label}>
            <p className="text-xs">{label}</p>
            <strong className="text-lg">{value}</strong>
          </div>
        ))}
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="min-w-0 space-y-5">
          {staff && (
            <SectionCard title="Equipment passport" bodyClassName="space-y-3 text-sm">
              <p>
                {p?.purchased ? 'Purchased ' + formatDate(p.purchased) : 'No purchase date'}{' '}
                {p?.price != null && ' · ' + formatINR(p.price)}
              </p>
              <p>{p?.warranty ? 'Warranty through ' + formatDate(p.warranty) : 'No warranty recorded'}</p>
              <p>
                {d.inspection ? 'Inspection valid through ' + formatDate(d.inspection) : 'No inspection date'}{' '}
                {p?.serviced && ' · Last cleared ' + formatDate(p.serviced)}
              </p>
              {p?.interval_hours && (
                <div>
                  <label className="grid gap-2">
                    Hours since service · {d.since} / {p.interval_hours}
                    <progress
                      className="w-full accent-orange-600"
                      max={p.interval_hours}
                      value={Math.min(d.since, p.interval_hours)}
                    />
                  </label>
                  {d.due && (
                    <p className="font-medium text-status-rejected">
                      New reservations and collection are blocked. Review upcoming bookings and arrange service.
                    </p>
                  )}
                </div>
              )}
              {p?.retired_at && (
                <p>
                  Retired {formatDateTime(p.retired_at)} · {p.retirement}
                </p>
              )}
              {d.owner && !d.archived && (
                <>
                  <div className="flex flex-wrap gap-4 text-link underline">
                    <Link href={'/owner/lab?resource=' + id}>Inspections</Link>
                    <Link href={'/owner/resources/' + id + '#equipment-controls'}>Schedule maintenance</Link>
                    <Link href={'/training?id=' + id}>Training</Link>
                  </div>
                  <details>
                    <summary className="mb-3 cursor-pointer font-semibold">Edit passport</summary>
                    <WorkflowForm action={save('passport')} label="Save passport">
                      <label>
                        Purchase date
                        <Input type="date" name="purchased" max={indiaDate()} defaultValue={p?.purchased ?? ''} />
                      </label>
                      <label>
                        Price (₹)
                        <Input type="number" name="price" min="0" step="0.01" defaultValue={p?.price ?? ''} />
                      </label>
                      <label>
                        Warranty through
                        <Input type="date" name="warranty" defaultValue={p?.warranty ?? ''} />
                      </label>
                      <label>
                        Preventive service interval (hours)
                        <Input
                          type="number"
                          name="hours"
                          min={1}
                          required={!!p?.interval_hours}
                          max={p?.interval_hours ?? 100000}
                          defaultValue={p?.interval_hours ?? ''}
                        />
                      </label>
                      <p>
                        Returned loan hours count toward this limit. Once set, it can only be reduced. Independent
                        service clearance resets usage.
                      </p>
                    </WorkflowForm>
                  </details>
                </>
              )}
            </SectionCard>
          )}
          {staff && (
            <SectionCard title="Consumables & accessories" bodyClassName="space-y-4">
              {d.stock.map((s) => (
                <details key={s.label + s.updated_at}>
                  <summary className="mb-2 cursor-pointer text-sm">
                    {s.label} · {s.quantity} left · reorder at {s.minimum}
                    {s.quantity <= s.minimum && <strong className="text-status-pending"> · Low stock</strong>}
                  </summary>
                  {d.owner && !d.archived && (
                    <WorkflowForm action={save('stock')} label="Update count">
                      <input type="hidden" name="stamp" value={s.updated_at} />
                      <input type="hidden" name="label" value={s.label} />
                      <StockFields {...s} />
                    </WorkflowForm>
                  )}
                </details>
              ))}
              {!d.stock.length && <p className="text-sm">No stock recorded.</p>}
              {d.owner && !d.archived && (
                <WorkflowForm action={save('stock')} label="Add item">
                  <label>
                    Item and unit
                    <Input name="label" placeholder="Gloves (pairs)" minLength={2} maxLength={100} required />
                  </label>
                  <StockFields />
                </WorkflowForm>
              )}
            </SectionCard>
          )}
        </div>
        <div className="min-w-0 space-y-5">
          {staff && !d.archived && !d.orders.some((o) => o.cleared === null) && (
            <SectionCard
              title="Assign service"
              description="Select a campus resource manager as technician. Schedule downtime separately under maintenance."
            >
              <WorkflowForm action={save('assign')} label="Assign work order">
                <label>
                  Technician
                  <NativeSelect name="technician" required defaultValue="">
                    <option value="">Choose staff</option>
                    {d.technicians.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name || 'Staff'} · {t.id.slice(0, 8)}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
                <label>
                  Service required
                  <Textarea name="note" minLength={5} maxLength={500} required />
                </label>
              </WorkflowForm>
            </SectionCard>
          )}
          <SectionCard
            title={staff ? 'Service history' : 'Technician workspace'}
            bodyClassName="space-y-5 text-sm"
          >
            {!d.orders.length && <p>No work orders yet.</p>}
            {d.orders.map((o) => (
              <article key={o.id} className="space-y-3 border-b border-line pb-4">
                <h3 className="font-semibold">
                  {o.mine ? 'Assigned to you' : o.name || 'Technician'} · {formatDate(o.created_at)}
                </h3>
                <p>{o.task}</p>
                {o.report && (
                  <p>
                    Report · {o.report} {o.amount != null && ' · ' + formatINR(o.amount)}
                  </p>
                )}
                {o.cleared !== null ? (
                  <p>
                    {o.cleared ? 'Cleared' : 'Closed without clearance'}{' '}
                    {o.reviewed_at && formatDateTime(o.reviewed_at)}
                  </p>
                ) : d.archived ? (
                  <p>Restore the archived listing to resume service.</p>
                ) : o.mine ? (
                  o.report ? (
                    <p>Awaiting independent review.</p>
                  ) : (
                    <WorkflowForm action={save('report')} label="Request clearance">
                      <input type="hidden" name="order" value={o.id} />
                      <label>
                        Service report and safety checks
                        <Textarea name="note" required minLength={10} maxLength={1000} />
                      </label>
                      <label>
                        Service cost (₹)
                        <Input name="amount" type="number" required min="0" step="0.01" />
                      </label>
                    </WorkflowForm>
                  )
                ) : (
                  staff && (
                    <>
                      {o.report && (
                        <WorkflowForm action={save('clear')} label="Clear service interval">
                          <input type="hidden" name="order" value={o.id} />
                          <p>
                            Requires two-step verification. Damage and inspection holds must be released
                            separately.
                          </p>
                        </WorkflowForm>
                      )}
                      <WorkflowForm action={save('reject')} label="Close without clearance" danger>
                        <input type="hidden" name="order" value={o.id} />
                      </WorkflowForm>
                    </>
                  )
                )}
              </article>
            ))}
          </SectionCard>
          {d.owner && !d.archived && (
            <details className="surface-panel p-5">
              <summary className="mb-3 cursor-pointer font-semibold text-status-rejected">
                Retire equipment permanently
              </summary>
              <WorkflowForm action={save('retire')} label="Retire permanently" danger>
                <p>
                  Requires two-step verification. Retained records remain visible for audit. Use Archive in
                  resource settings for a reversible change.
                </p>
                <label>
                  Reason
                  <Textarea name="note" minLength={10} maxLength={500} required />
                </label>
                <label className="grid-cols-[auto_1fr] items-center">
                  <input type="checkbox" name="confirm" value="yes" required />I understand this cannot be undone.
                </label>
              </WorkflowForm>
            </details>
          )}
        </div>
      </div>
    </>
  )
}

function StockFields({ quantity, minimum }: { quantity?: number; minimum?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <label>
        Count
        <Input type="number" name="quantity" defaultValue={quantity} min="0" required />
      </label>
      <label>
        Reorder at
        <Input type="number" name="minimum" defaultValue={minimum} min="0" required />
      </label>
    </div>
  )
}
