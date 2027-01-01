import { workspaceInfo } from '@/components/app/workspace-frame'
import { requireAuthenticatedUser } from '@/lib/auth/server'
import { Badge } from '@/components/status-badge'
import { MonitorSmartphone, History, Mail } from 'lucide-react'
import { JumpLinks, ToolWorkspace } from '@/components/app/tool-workspace'
import { RouteLink as Link } from '@/components/ui/route-link'
import { PageHeader, SectionCard } from '@/components/page-header'
import { Passkeys } from '@/components/auth/passkeys'
import { WorkflowForm } from '@/components/app/workflow-form'
import { AccountSecurity } from '@/components/auth/account-security'
import { AccountPrivacy } from '@/components/app/account-privacy'
import { formatDateTime } from '@/lib/format'
import { safetyCenter } from './api'
import { revokeOthers, saveSafety } from './actions'

export const metadata = { title: 'Security and privacy' }

type Personal = {
  sessions: { id: string; device: string; browser?:string; ends?:string; started: string; updated: string; current: boolean }[] | null
  events: { event: string; happened: string }[] | null
  failures: number | null
  preferences: { revision: number; allowed: boolean; at: string }[]

}

export default async function Security() {
  const { user, supabase } = await requireAuthenticatedUser()
  const [{data},info,{data:memberships}] = await Promise.all([
    safetyCenter<Personal>('mine'), workspaceInfo(),
    supabase.from('institution_memberships').select('id,institutions(name)').eq('user_id',user.id).eq('status','active'),
  ])
  const campuses = ((memberships ?? []) as unknown as {id:string; institutions:{name:string}|null}[]).map(row=>({id:row.id,name:row.institutions?.name || 'Your university'}))
  const requests = campuses.length ? await supabase.from('account_requests').select('id,membership_id,status,kind,updated_at')
    .in('membership_id',campuses.map(c=>c.id)).order('updated_at',{ascending:false}).limit(100) : {data:[],error:null}
  const sessions = data?.sessions ?? []
  const others = sessions.filter(s => !s.current)
  const verified = user.factors?.some(f => f.status === 'verified' && f.factor_type === 'totp')
  const enrollment = (info?.role==='institution'||info?.role==='owner'||process.env.RESOURCEHUB_TOTP_ENROLLMENT==='true')
  const recent = sessions.filter(session => Date.parse(session.updated) >= Date.now() - 86400000)
  return <ToolWorkspace area="Account">
    <PageHeader title="Security and privacy" description="Review devices, protect your account and control how your information is used."
      actions={<Link className="inline-flex min-h-11 items-center text-sm font-semibold text-link underline" href="/login?next=%2Fsecurity">Confirm sign-in again</Link>}/>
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
      <JumpLinks sections={{devices:'Devices', activity:'Sign-in history', ...(enrollment || verified ? {'account-security':'Sign-in methods'} : {}),'account-privacy':'Privacy and data', invitations:'Contact preferences'}}/>
    </>}
    {!data ? <p role="alert">Security details are unavailable. Verify your account and reload to try again.</p> :
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="min-w-0 space-y-5">
          <SectionCard id="devices" icon={<MonitorSmartphone />} title="Signed-in devices" description="To sign out devices or download your data, confirm your sign-in within the last 15 minutes. Up to 100 sessions. A signed-out device may still have access until its current token expires.">
            {recent.length >= 3 && <p role="status" className="mb-4 font-semibold">{recent.length} sessions updated in the past day. Check for unfamiliar devices.</p>}
            {!sessions.some(s => s.current) && <p className="mb-4 text-sm">Device details for your current sign-in are unavailable.</p>}
            {sessions.map(s => <div key={s.id} className={s.current ? 'rounded-lg bg-surface p-4 text-sm' : 'space-y-2 border-b border-line py-4 text-sm'}>
              <div className="flex flex-wrap items-center gap-2"><strong>{s.browser ? s.browser+' · ':''}{s.device}</strong>{s.current && <Badge tone="approved">This session</Badge>}</div>
              <p className="text-ink-muted">Signed in {formatDateTime(s.started)}<br/>Updated {formatDateTime(s.updated)}{s.ends && ' · Ends '+formatDateTime(s.ends)}</p>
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
          {(enrollment || verified) && <AccountSecurity hideRemoteLogout canEnroll={enrollment} destination="/security"
            factors={(user.factors ?? []).filter(f=>f.factor_type==='totp' && f.status==='verified').map(f=>f.id)}/>}
          <Passkeys/>
          <details className="surface-panel p-4 text-sm">
            <summary className="cursor-pointer py-2 font-semibold">Lost a device or see an unfamiliar sign-in?</summary>
            <ol className="list-inside list-decimal space-y-2 py-3">
              <li>Keep this trusted session open. Sign out the missing device above.</li>
              <li>Use the password reset link on the login page or secure your campus identity provider.</li>
              <li>Contact your university to recover your authenticator. Never share a code or setup key.</li>
            </ol>
            <Link className="inline-flex min-h-11 items-center text-link underline" href="/support">Get account help</Link>
          </details>
          <SectionCard icon={<History />} id="activity" title="Sign-in activity">
            <p className="mb-3 text-sm">{data.failures === null ? 'Sign-in history unavailable.' :
              data.failures + ' recorded failed sign-ins in 30 days. Some failures may be absent from provider logs.'}</p>
            <ul>{data.events?.map((event, i) => <li key={i} className="border-t border-line py-2 text-sm">
              {event.event.replaceAll('_', ' ')} · {formatDateTime(event.happened)}
            </li>)}</ul>
          </SectionCard>
        </div>
        <div className="min-w-0 space-y-5">
          <AccountPrivacy campuses={campuses} requests={!memberships || requests.error ? null : requests.data}/>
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
          <div id="disputes" className="surface-panel p-4 text-sm">Need to challenge an application decision? <Link href="/access?disputes=1#disputes" className="inline-flex min-h-11 items-center font-medium text-link underline">View application disputes</Link></div>
        </div>
      </div>}
  </ToolWorkspace>
}
