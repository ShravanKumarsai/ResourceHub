import { Wallet, FlaskConical } from 'lucide-react'
import { InvoiceAmount } from '@/components/app/invoice-amount'
import { QRCodeSVG } from 'qrcode.react'
import { WorkflowForm } from '@/components/app/workflow-form'
import { SectionCard } from '@/components/page-header'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { formatDateTime, formatINR, indiaDate } from '@/lib/format'
import type { Project } from './model'
import { recordFinance } from './actions'
import { finance } from './finance-api'

type Invoice = {
  id: string
  booking: string
  campus: string
  beneficiary: string
  amount: number
  state: string
  receipt: string | null
}
type LedgerData = {
  centre: string | null
  allocation: number | null
  paid: number
  reserved: number
  available: number | null
  eligible: string[]
  invoices: Invoice[]
  events: { id: string; kind: string; event_date: string; description: string; booking_id: string | null }[]
}

function Transfer({ invoice }: { invoice: Invoice }) {
  const address = process.env.RESOURCEHUB_UPI_VPA?.trim()
  if (invoice.campus !== process.env.RESOURCEHUB_UPI_CAMPUS || invoice.state !== 'approved'
    || !address || !/^[a-z0-9._-]{2,128}@[a-z0-9.-]{2,64}$/i.test(address)) return null
  const params = new URLSearchParams({
    pa: address, pn: invoice.beneficiary, cu: 'INR', am: invoice.amount.toFixed(2),
    tn: 'ResourceHub ' + invoice.id, tr: invoice.id.replaceAll('-', ''),
  })
  const href = 'upi://pay?' + params.toString().replaceAll('+', '%20')
  return <details className="mt-2">
    <summary className="cursor-pointer py-3 font-semibold text-link">Payment instructions</summary>
    <p>Check {invoice.beneficiary} and {address} in your bank app. Pay once and keep the transaction reference for campus finance.</p>
    <QRCodeSVG value={href} size={196} marginSize={4} className="my-3 max-w-full" title="UPI payment code"/>
    <a className="inline-flex min-h-11 items-center font-semibold text-link underline" href={href}>
      Open UPI for {formatINR(invoice.amount)}
    </a>
    <p>Campus finance confirms settlement after checking the bank record.</p>
  </details>
}

export async function Ledger({ project }: { project: Project }) {
  const { data } = await finance<LedgerData>('ledger', { id: project.id })
  if (!data) return <div id="grant"><p id="timeline" role="alert">The grant and timeline are unavailable. Reload the project to retry.</p></div>
  const sessions = new Map(project.sessions.map(session => [session.id, session]))
  const describe = (id: string) => {
    const session = sessions.get(id)
    return session ? session.name + ' · ' + formatDateTime(session.starts_at) : 'Session unavailable'
  }
  return <>
    <SectionCard icon={<Wallet />} id="grant" title="Grant ledger">
      {data.centre && data.available !== null && <div className="mb-5 space-y-2 rounded-lg bg-canvas p-4 tabular-nums">
        <p className="font-semibold">{data.centre} · {formatINR(data.available)} available</p>
        <p className="text-sm">{formatINR(data.reserved)} committed · {formatINR(data.paid)} settled</p>
      </div>}
      {project.lead && <WorkflowForm action={recordFinance.bind(null, 'allocate', project.id, '')} label="Allocate grant">
        <label>Grant or cost centre<Input name="centre" maxLength={100} defaultValue={data.centre ?? ''} readOnly={data.invoices.length > 0} required/></label>
        <label>Allocation (₹)<Input type="number" name="amount" min={0} step="0.01" defaultValue={data.allocation ?? ''} required/></label>
        <p>Submitting an invoice reserves funds. Campus finance reviews each completed session.</p>
      </WorkflowForm>}
      {!data.centre && !project.lead && <p>The project lead can assign funding here.</p>}
      {project.lead && data.centre && data.eligible.length > 0 && <div className="mt-5 border-t border-line pt-4">
        <WorkflowForm action={recordFinance.bind(null, 'submit', project.id, '')} label="Submit invoice">
          <label>Confirmed return<NativeSelect name="booking" defaultValue="" required>
            <option value="">Select a priced session</option>
            {data.eligible.map(id => <option key={id} value={id}>{describe(id)} · {formatINR(sessions.get(id)?.actual ?? 0)}</option>)}
          </NativeSelect></label>
        </WorkflowForm>
      </div>}
      {data.invoices.map(invoice => <article key={invoice.id} className="mt-4 border-t border-line pt-4 text-sm">
        <InvoiceAmount amount={invoice.amount} state={invoice.state}/>
        <p>{describe(invoice.booking)} · {invoice.beneficiary}</p>
        <p className="text-ink-muted">Invoice {invoice.id}</p>
        {invoice.receipt && <p>Receipt {invoice.receipt}</p>}
        {project.lead && <Transfer invoice={invoice}/>}
      </article>)}
    </SectionCard>
    <SectionCard icon={<FlaskConical />} id="timeline" title="Research timeline">
      <WorkflowForm action={recordFinance.bind(null, 'event', project.id, '')} label="Add to timeline">
        <input type="hidden" name="key" value={crypto.randomUUID()}/>
        <label>Entry type<NativeSelect name="kind">
          <option>Experiment</option><option>Publication</option><option>Outcome</option>
        </NativeSelect></label>
        <label>Date<Input type="date" min="1900-01-01" max="2200-12-31" name="date" defaultValue={indiaDate()} required/></label>
        <label>Equipment needed, publication or outcome<Textarea name="description" minLength={3} maxLength={1600} required/></label>
        <label>Linked session<NativeSelect name="booking">
          <option value="">Optional for experiments</option>
          {project.sessions.map(s => <option key={s.id} value={s.id}>{describe(s.id)}</option>)}
        </NativeSelect></label>
        <p>Entries are shared with the project team. Attach a session to each publication and outcome.</p>
      </WorkflowForm>
      <ol className="mt-6 ml-1 border-l border-line">{data.events.map(event => <li key={event.id} className="relative space-y-1 pb-5 pl-5 text-sm before:absolute before:top-1.5 before:-left-[5px] before:size-2.5 before:rounded-full before:bg-action before:ring-4 before:ring-teal-soft">
        <strong>{event.kind} · <time dateTime={event.event_date}>{event.event_date}</time></strong>
        <p className="whitespace-pre-wrap">{event.description}</p>
        {event.booking_id && <p className="text-ink-muted">{describe(event.booking_id)}</p>}
      </li>)}</ol>
    </SectionCard>
  </>
}
