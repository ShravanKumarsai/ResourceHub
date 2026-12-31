import { requireAuthenticatedUser } from '@/lib/auth/server'
import { formatDateTime } from '@/lib/format'
import { SectionCard } from '@/components/page-header'
import { WorkflowForm } from '@/components/app/workflow-form'
import { Textarea } from '@/components/ui/textarea'
import { securityChange } from '@/app/security/actions'

type Network = {
  universities: number
  listed: number
  completed: number
  failed: number
  privileged: { event: string; date: string }[]
  scanner: { pending: number; late: number; clean: number; blocked: number; latest?: string; polled?: string }
  disputes: { id: string; name: string; date: string; note: string }[]
}
export async function Network() {
  const { supabase } = await requireAuthenticatedUser()
  const { data, error } = await supabase.rpc('safety_center', { p_action: 'network', p_data: {} })
  if (error || !data) return <p role="alert">Network health unavailable.</p>
  const n = data as unknown as Network,
    s = n.scanner
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <SectionCard title="Network health">
          <p>
            {n.universities} active universities · {n.listed} listings · {n.completed} completed bookings
          </p>
          <p className="my-3 text-sm">
            {n.failed} failed sign-ins reported in 24 hours. Auth audit logs may omit failures. Check provider logs
            for full coverage.
          </p>
          <details>
            <summary className="cursor-pointer py-2 font-semibold">Recent privileged activity</summary>
            {n.privileged.map((a, i) => (
              <p key={i} className="text-sm">
                {formatDateTime(a.date)} · {a.event}
              </p>
            ))}
          </details>
        </SectionCard>
        <SectionCard title="Evidence scanner">
          <p className="mb-2 text-sm">
            {s.polled ? 'Last queue check ' + formatDateTime(s.polled) : 'No queue check recorded yet.'}
            {s.polled && Date.now() - Date.parse(s.polled) > 45 * 60_000 && (
              <strong role="alert" className="block text-status-rejected">No check in 45 minutes. Inspect scanner scheduling and authentication.</strong>
            )}
          </p>
          <p>
            {s.pending} pending · {s.clean} cleared · {s.blocked} blocked
          </p>
          <p className="my-3 text-sm" role={s.late ? 'alert' : 'status'}>
            {s.late} waiting over 30 minutes.{' '}
            {s.latest ? 'Last verdict ' + formatDateTime(s.latest) : 'No current verdicts.'}
          </p>
          <p className="text-sm text-ink-muted">
            Unscanned and blocked documents stay private. Check the scanner workflow for delayed jobs.
          </p>
        </SectionCard>
      </div>
      <h2 className="text-xl font-semibold">Open disputes ({n.disputes.length})</h2>
      {n.disputes.map((d) => (
        <SectionCard title={d.name} key={d.id} description={formatDateTime(d.date)}>
          <p className="mb-3">{d.note}</p>
          <WorkflowForm
            label="Resolve and release dispute hold"
            action={securityChange.bind(null, 'resolve', d.id)}
            danger
          >
            <label>
              Decision shared with the applicant
              <Textarea name="note" minLength={12} maxLength={600} required />
            </label>
          </WorkflowForm>
        </SectionCard>
      ))}
    </>
  )
}
