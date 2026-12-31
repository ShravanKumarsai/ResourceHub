import { requireAuthenticatedUser } from '@/lib/auth/server'
import { formatDateTime } from '@/lib/format'
import { SectionCard, PageHeader } from '@/components/page-header'
import { RouteLink as Link } from '@/components/ui/route-link'
import { WorkflowForm } from '@/components/app/workflow-form'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { securityChange } from './actions'
import { Passkeys } from './passkeys'

type Account = {
  operator: boolean
  devices: { id: string; current: boolean; agent: string; created: string; seen: string }[]
  history: { date: string; decision: boolean; version: string }[]
  events: { date: string; event: string }[]
  campuses: { id: string; name: string }[]
  disputes: { id: string; note: string; date: string; outcome?: string }[]
}
export const metadata = { title: 'Security and privacy' }
export default async function Security() {
  const { supabase } = await requireAuthenticatedUser()
  const { data, error } = await supabase.rpc('safety_center', { p_action: 'account', p_data: {} })
  if (error || !data)
    return (
      <main className="container-page py-12">
        <p role="alert">Security information unavailable. Sign in again to retry.</p>
      </main>
    )
  const a = data as unknown as Account
  const recent = a.devices.filter((d) => Date.now() - Date.parse(d.created) < 86400000)
  return (
    <main id="main" className="container-page space-y-6 py-10 wrap-anywhere">
      <nav className="flex flex-wrap gap-x-5 text-sm font-semibold text-link [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center">
        <Link href="/auth/workspace">← Workspace</Link>
        <Link href="/auth/enroll">Two-step verification</Link>
        {a.operator && <Link href="/operator">Network administration</Link>}
      </nav>
      <PageHeader
        title="Security and privacy"
        description="Review devices, account changes and personal data requests."
      />
      {recent.some((d) => !d.current) && (
        <p role="status" className="rounded-xl bg-status-pending-bg p-4 text-status-pending">
          Another session started in the past day. Review unfamiliar devices and reset your password if needed.
        </p>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <SectionCard
            title="Signed-in devices"
            description="Revoking a session stops refreshes. Issued access tokens may work until expiry."
          >
            {a.devices.map((d) => (
              <article key={d.id} className="space-y-2 border-b border-line py-3 text-sm">
                <strong>
                  {d.current ? 'This session' : 'Other session'} · {formatDateTime(d.seen)} IST
                </strong>
                <p className="text-ink-muted">{d.agent}</p>
                {!d.current && (
                  <WorkflowForm action={securityChange.bind(null, 'revoke', d.id)} danger label="Revoke session" />
                )}
              </article>
            ))}
          </SectionCard>
          {process.env.NEXT_PUBLIC_RESOURCEHUB_PASSKEYS === 'true' && (
            <SectionCard title="Passkeys">
              <Passkeys />
            </SectionCard>
          )}
          <SectionCard
            title="Authentication history"
            description="Latest events reported by the identity provider in the past 30 days."
          >
            {!a.events.length && <p>No recent events reported.</p>}
            {a.events.map((e, i) => (
              <p key={i} className="border-b border-line py-2 text-sm">
                {formatDateTime(e.date)} · {e.event.replaceAll('_', ' ')}
              </p>
            ))}
          </SectionCard>
        </div>
        <div className="space-y-6">
          <SectionCard
            title="Research contact"
            description="Allow your university to contact you about voluntary research studies. This is optional and can be withdrawn at any time."
          >
            <WorkflowForm label="Save preference" action={securityChange.bind(null, 'consent', undefined)}>
              <label>
                Permission
                <NativeSelect name="decision" defaultValue={a.history[0]?.decision ? 'yes' : 'no'}>
                  <option value="no">Do not contact me</option>
                  <option value="yes">Allow invitations</option>
                </NativeSelect>
              </label>
            </WorkflowForm>
            <h3 className="mt-4 font-semibold">Consent history</h3>
            {!a.history.length && <p className="text-sm">No consent recorded. Invitations are off.</p>}
            {a.history.map((e, i) => (
              <p key={i} className="mt-2 text-sm">
                {formatDateTime(e.date)} · {e.version} · {e.decision ? 'Allowed' : 'Declined'}
              </p>
            ))}
          </SectionCard>
          <SectionCard
            title="Disputes and retention"
            description="Campus account corrections and removal requests are in your workspace Account page. Closed evidence is reviewed after at least a year. Orphaned uploads are reviewed after seven days."
          >
            <p className="mb-4 text-sm">
              Opening a dispute places your application evidence on hold until an independent operator responds.
              Review does not guarantee deletion. Exclude sensitive document numbers.
            </p>
            {a.campuses.length > 0 && (
              <WorkflowForm label="Open dispute" action={securityChange.bind(null, 'dispute', undefined)}>
                <label>
                  University
                  <NativeSelect name="campus">
                    {a.campuses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
                <label>
                  What needs review?
                  <Textarea name="note" minLength={12} maxLength={600} required />
                </label>
              </WorkflowForm>
            )}
            {a.disputes.map((d) => (
              <article key={d.id} className="mt-4 border-t border-line py-3 text-sm">
                <strong>{formatDateTime(d.date)}</strong>
                <p>{d.note}</p>
                <p>{d.outcome || 'Awaiting review · hold active'}</p>
              </article>
            ))}
          </SectionCard>
        </div>
      </div>
    </main>
  )
}
