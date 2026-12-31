import { requireInstitutionAdmin } from '@/lib/auth/institution-admin'
import { PageHeader, SectionCard } from '@/components/page-header'
import { WorkflowForm } from '@/components/app/workflow-form'
import { Input } from '@/components/ui/input'
import { formatINR, formatDateTime } from '@/lib/format'
import { updateLedger } from '@/app/projects/actions'
import type { Invoice } from '@/app/projects/ledger'

export default async function Finance() {
  const { supabase, institution } = await requireInstitutionAdmin()
  const { data, error } = await supabase.rpc('project_ledger', {
    p_action: 'finance',
    p_data: { campus: institution.id },
  })
  const invoices = data as unknown as Invoice[]
  return (
    <div className="space-y-5 wrap-anywhere">
      <PageHeader
        title="Finance review"
        description={
          institution.name +
          ' · Verify charges against the booking and settle only after independent bank or cost-centre confirmation.'
        }
      />
      {error ? (
        <p role="alert">Cannot load invoices. Check your two-step verification.</p>
      ) : !invoices.length ? (
        <p>No charges awaiting review.</p>
      ) : (
        invoices.map((i) => {
          const action = (op: string) => updateLedger.bind(null, op, { campus: institution.id, id: i.id })
          return (
            <SectionCard
              key={i.id}
              title={i.name + ' · ' + formatINR(i.amount)}
              description={i.state + ' · ' + i.centre}
            >
              <p className="mb-4 text-sm">
                {formatDateTime(i.starts)} · Booking {i.booking}
                <br />
                Invoice {i.id} {i.receipt && ' · Receipt ' + i.receipt}
              </p>
              {i.state === 'submitted' && (
                <div className="flex flex-wrap gap-3">
                  <WorkflowForm action={action('approve')} label="Approve invoice" />
                  <WorkflowForm action={action('decline')} danger label="Decline charge" />
                </div>
              )}
              {i.state === 'approved' && (
                <WorkflowForm action={action('settle')} label="Confirm settlement">
                  <label>
                    Verified receipt reference
                    <Input name="receipt" minLength={6} maxLength={64} required />
                  </label>
                </WorkflowForm>
              )}
            </SectionCard>
          )
        })
      )}
    </div>
  )
}
