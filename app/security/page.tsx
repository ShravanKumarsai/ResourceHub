import { workspaceInfo } from '@/components/app/workspace-frame'
import { requireAuthenticatedUser } from '@/lib/auth/server'
import { Badge } from '@/components/status-badge'
import { MonitorSmartphone, History, Mail, MessagesSquare } from 'lucide-react'
import { JumpLinks, ToolWorkspace } from '@/components/app/tool-workspace'
import { RouteLink as Link } from '@/components/ui/route-link'
import { PageHeader, SectionCard } from '@/components/page-header'
import { Passkeys } from '@/components/auth/passkeys'
import { WorkflowForm } from '@/components/app/workflow-form'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { formatDateTime } from '@/lib/format'
import { safetyCenter } from './api'
import { revokeOthers, saveSafety } from './actions'

export const metadata = { title: 'Security and privacy' }

type Personal = {
  sessions: { id: string; device: string; started: string; updated: string; current: boolean }[] | null
  events: { event: string; happened: string }[] | null
  failures: number | null
  preferences: { revision: number; allowed: boolean; at: string }[]
  applications: { id: string; name: string | null; kind: string; at: string }[]
  disputes: { id: string; application: string; opened: string; summary: string; resolved: string | null; resolution: string | null }[]
}

export default async function Security() {
  const [{ data }, info] = await Promise.all([safetyCenter<Personal>('mine'), workspaceInfo()])
  const { user } = await requireAuthenticatedUser()
  const sessions = data?.sessions ?? []
  const others = sessions.filter(s => !s.current)
  const verified = user.factors?.some(f => f.status === 'verified' && f.factor_type === 'totp')
  const profile = info && info.role !== 'personal' ? '/' + info.role + '/profile' : null
  const recent = sessions.filter(session => Date.parse(session.updated) >= Date.now() - 86400000)
  return <ToolWorkspace area="Account">
    <PageHeader title="Security and privacy" description="Review sign-ins, choose whether to receive research invitations and challenge application decisions."
      actions={profile && <Link className="inline-flex min-h-11 items-center text-sm font-semibold text-link underline" href={profile + '#account-security'}>Account security</Link>}/>
    {data && <>
      <dl className="surface-panel grid divide-y divide-line text-sm lg:grid-cols-3 lg:divide-x lg:divide-y-0">
        {[
          ['Two-step sign-in', verified ? 'Authenticator connected' : 'No authenticator connected'],
          ['Other sessions', data.sessions == null ? 'Unavailable' : String(others.length)],
          ['Research invitations', data.preferences[0]?.allowed ? 'Allowed' : 'Off'],
        ].map(([label, value]) => <div key={label} className="flex flex-wrap items-center justify-between gap-1 p-4 lg:block">
          <dt className="text-ink-muted">{label}</dt><dd className="font-semibold lg:mt-1">{value}</dd>
        </div>)}
      </dl>
      <JumpLinks sections={{devices:'Devices', activity:'Sign-in history', invitations:'Contact preferences', disputes:'Disputes'}}/>
    </>}
    {!data ? <p role="alert">Security details are unavailable. Verify your account and reload to try again.</p> :
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="min-w-0 space-y-5">
          <SectionCard id="devices" icon={<MonitorSmartphone />} title="Signed-in devices" description="Up to 100 sessions. A signed-out device may still have access until its current token expires.">
            {recent.length >= 3 && <p role="status" className="mb-4 font-semibold">{recent.length} sessions updated in the past day. Check for unfamiliar devices.</p>}
            {!sessions.some(s => s.current) && <p className="mb-4 text-sm">Device details for your current sign-in are unavailable.</p>}
            {sessions.map(s => <div key={s.id} className={s.current ? 'rounded-lg bg-surface p-4 text-sm' : 'space-y-2 border-b border-line py-4 text-sm'}>
              <div className="flex flex-wrap items-center gap-2"><strong>{s.device}</strong>{s.current && <Badge tone="approved">This session</Badge>}</div>
              <p className="text-ink-muted">Signed in {formatDateTime(s.started)}<br/>Updated {formatDateTime(s.updated)}</p>
              {!s.current && <details>
                <summary className="min-h-11 cursor-pointer py-3 font-medium text-link">Sign out {s.device} · {formatDateTime(s.started)}</summary>
                <WorkflowForm action={saveSafety.bind(null, 'revoke', s.id)} label="Confirm sign-out" danger>
                  <label className="grid-cols-[auto_1fr] items-center"><input type="checkbox" name="confirm" value="yes" required/>End only this other session and keep me signed in here</label>
                </WorkflowForm>
              </details>}
            </div>)}
            {(others.length > 0 || !data.sessions || !sessions.some(s => s.current)) &&
              <details className="mt-4">
                <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-status-rejected">Sign out all other devices</summary>
                <WorkflowForm action={revokeOthers} label="Sign out other devices" danger>
                  <label className="grid-cols-[auto_1fr] items-center">
                    <input type="checkbox" name="confirm" value="yes" required/>Keep only this device signed in
                  </label>
                </WorkflowForm>
              </details>}
          </SectionCard>
          <Passkeys/>
          <SectionCard icon={<History />} id="activity" title="Sign-in activity">
            <p className="mb-3 text-sm">{data.failures === null ? 'Sign-in history unavailable.' :
              data.failures + ' recorded failed sign-ins in 30 days. Some failures may be absent from provider logs.'}</p>
            <ul>{data.events?.map((event, i) => <li key={i} className="border-t border-line py-2 text-sm">
              {event.event.replaceAll('_', ' ')} · {formatDateTime(event.happened)}
            </li>)}</ul>
          </SectionCard>
        </div>
        <div className="min-w-0 space-y-5">
          <SectionCard icon={<Mail />} id="invitations" title="Research invitations">
            <WorkflowForm action={saveSafety.bind(null, 'consent', '')} label="Save preference">
              <label className="grid-cols-[auto_1fr] items-center">
                <input type="checkbox" name="allowed" value="yes" defaultChecked={data.preferences[0]?.allowed ?? false}/>
                Allow ResourceHub to contact me about optional research studies
              </label>
              <p>You can withdraw at any time. This choice has no effect on bookings.</p>
            </WorkflowForm>
            <ul className="mt-4">{data.preferences.map((preference, i) => <li key={i} className="border-t border-line py-2 text-sm">
              Research contact v{preference.revision} · {preference.allowed ? 'Allowed' : 'Declined'} · {formatDateTime(preference.at)}
            </li>)}</ul>
            <p className="mt-3 text-sm text-ink-muted">Need to correct or remove your personal data? <Link href="/support" className="font-medium text-link underline">Get help</Link></p>
          </SectionCard>
          <SectionCard icon={<MessagesSquare />} id="disputes" title="Application disputes" description="An independent operator reviews each case. Your evidence stays on hold during review.">
            {data.applications.length > 0 ? <WorkflowForm action={saveSafety.bind(null, 'dispute', '')} label="Open dispute">
              <label>Application<NativeSelect name="application" defaultValue="" required>
                <option value="">Select a record</option>
                {data.applications.map(a => <option value={a.id} key={a.id}>{a.name ?? 'Registration'} · {a.kind} · {formatDateTime(a.at)}</option>)}
              </NativeSelect></label>
              <label>What needs review?<Textarea name="note" minLength={12} maxLength={1200} required/></label>
              <p>Omit passwords, document numbers and bank details.</p>
            </WorkflowForm> : <p>No applications are available to dispute. <Link href="/access" className="inline-flex min-h-11 items-center text-link underline">View applications</Link></p>}
            {data.disputes.map(d => <article className="mt-4 space-y-2 border-t border-line pt-4 text-sm" key={d.id}>
              <Link className="inline-flex min-h-11 items-center font-semibold text-link" href={'/access?case=' + d.application}>
                {d.resolved ? 'Resolved' : 'Under review'} · Opened {formatDateTime(d.opened)}
              </Link>
              <p>{d.summary}</p>
              {d.resolved && <p>Response on {formatDateTime(d.resolved)} · {d.resolution}</p>}
            </article>)}
          </SectionCard>
        </div>
      </div>}
  </ToolWorkspace>
}
