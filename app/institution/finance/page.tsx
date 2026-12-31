import { InvoiceAmount } from '@/components/app/invoice-amount'
import { Receipt, ShieldCheck } from 'lucide-react'
import { requireInstitutionAdmin } from '@/lib/auth/institution-admin'
import { WorkflowForm } from '@/components/app/workflow-form'
import { EmptyState, PageHeader, SectionCard } from '@/components/page-header'
import { Input } from '@/components/ui/input'
import { formatDateTime } from '@/lib/format'
import { finance } from '@/app/projects/finance-api'
import { recordFinance } from '@/app/projects/actions'

export const metadata = { title: 'Finance review' }

type QueueRow = {
  id: string; state: string; amount: number; date: string; own: boolean
  name: string; centre: string; receipt: string | null; instrument: string; session: string
}

export default async function FinanceReview() {
  const { institution } = await requireInstitutionAdmin()
  const { data, error } = await finance<QueueRow[]>('review', { campus: institution.id })
  return <div className="min-w-0 space-y-6 wrap-anywhere">
    <PageHeader title="Finance review" description={institution.name + ' · Match the invoice and amount to the bank record before recording a receipt.'}/>
    {error?.code === '42501' ? <div role="alert" className="surface-panel flex items-start gap-3 p-5">
        <ShieldCheck aria-hidden className="shrink-0 text-link"/>
        <p>Finance review requires two-step verification and active administrator access.</p>
      </div>
      : !data ? <p role="alert">Unable to load the invoice queue. Reload to retry.</p>
      : data.length === 0 ? <EmptyState icon={Receipt} title="No invoices to review" description="Submitted invoices for this campus will appear here."/>
      : <div className="grid items-start gap-5 lg:grid-cols-2">{data.map(item => <SectionCard key={item.id} title={item.name}>
        <InvoiceAmount amount={item.amount} state={item.state}/>
        <p>{item.centre} · {item.instrument} · {formatDateTime(item.session)}</p>
        <p className="mb-4 text-sm text-ink-muted">Invoice {item.id} · Submitted {formatDateTime(item.date)}</p>
        {item.receipt && <p>Receipt {item.receipt}</p>}
        {item.own && (item.state === 'submitted' || item.state === 'approved') && <p>Another administrator must review your invoice.</p>}
        {!item.own && item.state === 'submitted' && <>
          <p className="mb-3 text-sm">Declining releases the funds and permanently closes this request.</p>
          <div className="flex flex-wrap gap-3">
            <WorkflowForm action={recordFinance.bind(null, 'approve', item.id, institution.id)} label="Approve"/>
            <WorkflowForm action={recordFinance.bind(null, 'decline', item.id, institution.id)} label="Decline" danger/>
          </div>
        </>}
        {!item.own && item.state === 'approved' && <WorkflowForm action={recordFinance.bind(null, 'settle', item.id, institution.id)} label="Confirm settlement">
          <label>Receipt or bank reference<Input name="receipt" minLength={4} maxLength={80} required/></label>
          <p>Use 4–80 letters or numbers with periods, slashes, underscores or hyphens.</p>
        </WorkflowForm>}
      </SectionCard>)}</div>}
  </div>
}
