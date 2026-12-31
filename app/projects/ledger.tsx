import { QRCodeSVG } from 'qrcode.react'
import { SectionCard } from '@/components/page-header'
import { WorkflowForm } from '@/components/app/workflow-form'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { requireAuthenticatedUser } from '@/lib/auth/server'
import { formatDateTime, formatINR } from '@/lib/format'
import { updateLedger } from './actions'
import type { Project } from './model'

export type Invoice = {
  id: string
  booking: string
  name: string
  campus: string
  centre: string
  amount: number
  state: string
  receipt?: string
  starts: string
}
type Ledger = {
  timeline: { id: string; date: string; kind: string; summary: string; booking: string }[]
  funds: { id: string; centre: string; allocation: number; spent: number; committed: number }[]
  invoices: Invoice[]
}
function Pay({ invoice: i }: { invoice: Invoice }) {
  // Enable per campus only after finance has independently confirmed the beneficiary.
  const vpa = process.env.RESOURCEHUB_UPI_CAMPUS === i.campus && process.env.RESOURCEHUB_UPI_VPA
  if (!vpa || !/^[\w.-]{2,100}@[a-z0-9]{2,32}$/i.test(vpa))
    return <p>Contact campus finance for settlement instructions.</p>
  const uri =
    'upi://pay?' +
    new URLSearchParams({
      pa: vpa,
      pn: i.name,
      am: i.amount.toFixed(2),
      cu: 'INR',
      tn: 'Invoice ' + i.id,
      tr: i.id.replaceAll('-', ''),
    })
      .toString()
      .replaceAll('+', '%20')
  return (
    <details>
      <summary className="cursor-pointer py-3 font-semibold text-link">Pay via UPI</summary>
      <p>
        Verify {i.name} · {vpa} in your banking app. Check prior transfers before paying. Finance confirms receipt
        manually.
      </p>
      <QRCodeSVG className="my-4" size={192} marginSize={4} title="UPI payment" value={uri} />
      <a className="text-link underline" href={uri}>
        Open UPI app · {formatINR(i.amount)}
      </a>
    </details>
  )
}
export async function Ledger({ p }: { p: Project }) {
  const { supabase } = await requireAuthenticatedUser()
  const { data, error } = await supabase.rpc('project_ledger', { p_action: 'read', p_data: { project: p.id } })
  if (error || !data) return <p role="alert">Project timeline and accounts unavailable.</p>
  const { timeline, funds, invoices } = data as unknown as Ledger
  const action = (op: string) => updateLedger.bind(null, op, { project: p.id })
  const eligible = p.sessions.filter(
    (s) => s.status === 'completed' && (s.actual ?? 0) > 0 && !invoices.some((i) => i.booking === s.id),
  )
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <SectionCard
        title="Experiment timeline"
        description="Share plans, equipment needs and results with the project team."
      >
        <WorkflowForm action={action('entry')} label="Add to timeline">
          <label>
            Entry
            <NativeSelect name="kind">
              <option value="experiment">Experiment plan</option>
              <option value="publication">Publication</option>
              <option value="outcome">Outcome</option>
            </NativeSelect>
          </label>
          <label>
            Date
            <Input type="date" name="date" required />
          </label>
          <label>
            Equipment session
            <NativeSelect name="booking">
              <option value="">Unscheduled plan</option>
              {p.sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {formatDateTime(s.starts_at)}
                </option>
              ))}
            </NativeSelect>
          </label>
          <label>
            Equipment needed, findings or citation
            <Textarea name="summary" required minLength={3} maxLength={600} />
          </label>
        </WorkflowForm>
        <ol className="mt-5">
          {timeline.map((t) => (
            <li className="border-t border-line py-4 text-sm" key={t.id}>
              <strong>
                {t.date} · {t.kind}
              </strong>{' '}
              {p.sessions.find((s) => s.id === t.booking)?.name}
              <p className="mt-1 whitespace-pre-line">{t.summary}</p>
            </li>
          ))}
        </ol>
      </SectionCard>
      <SectionCard title="Grant accounts" description="Track commitments separately from your planning budget.">
        {funds.map((g) => (
          <div key={g.id} className="mb-4 text-sm">
            <strong>
              {g.centre} · {formatINR(g.allocation - g.committed - g.spent)} available
            </strong>
            <p>
              {formatINR(g.allocation)} allocated · {formatINR(g.committed)} committed · {formatINR(g.spent)}{' '}
              settled
            </p>
          </div>
        ))}
        {p.lead && (
          <WorkflowForm action={action('fund')} label="Allocate grant">
            <label>
              Grant or cost centre
              <Input name="centre" minLength={2} maxLength={80} required />
            </label>
            <label>
              Allocation (₹)
              <Input type="number" name="allocation" min="0.01" step="0.01" required />
            </label>
          </WorkflowForm>
        )}
        <h3 className="my-4 font-semibold">Session invoices</h3>
        {p.lead && eligible.length > 0 && funds.length > 0 ? (
          <WorkflowForm action={action('submit')} label="Request finance approval">
            <label>
              Cost centre
              <NativeSelect name="fund">
                {funds.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.centre}
                  </option>
                ))}
              </NativeSelect>
            </label>
            <label>
              Verified usage
              <NativeSelect name="booking">
                {eligible.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · {formatDateTime(s.starts_at)} · {formatINR(s.actual!)}
                  </option>
                ))}
              </NativeSelect>
            </label>
          </WorkflowForm>
        ) : (
          <p className="text-sm">
            The lead can submit priced, returned sessions against a grant for campus approval.
          </p>
        )}
        {invoices.map((i) => (
          <div key={i.id} className="mt-3 border-t border-line py-3 text-sm">
            <strong>
              {formatINR(i.amount)} · {i.state} · {i.centre}
            </strong>
            <p>
              {i.name} · {p.sessions.find((s) => s.id === i.booking)?.name}
            </p>
            <p>Invoice {i.id}</p>
            {p.lead && i.state === 'approved' && <Pay invoice={i} />}
          </div>
        ))}
      </SectionCard>
    </div>
  )
}
