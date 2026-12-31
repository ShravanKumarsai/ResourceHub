import { requireAuthenticatedUser } from '@/lib/auth/server'
import { getNotificationDeliveryReadiness, isNotificationSchedulerConfigured } from '@/lib/notifications/config'
import { SectionCard } from '@/components/page-header'
import { RouteLink as Link } from '@/components/ui/route-link'
import { WorkflowForm } from '@/components/app/workflow-form'
import { Textarea } from '@/components/ui/textarea'
import { formatDateTime } from '@/lib/format'
import { saveSafety } from '@/app/security/actions'
import { safetyCenter } from '@/app/security/api'

type Overview = {
  scanner: { polled: string | null; pending: number; overdue: number; blocked: number; clean: number }
  disputes: {
    id: string; application: string; opened: string; summary: string; campus: string | null
    stage: string; kind: string; conflict: boolean
  }[]
  activity: { action: string; at: string; campus: string | null }[]
}

type Health = {
  since: string
  scanner: string | null
  lastSuccess: string | null
  lastIssue: string | null
  workerIssues: number
  queue: { due: number; late: number; expired: number }
  failed: number
  errors: Partial<Record<'action'|'proxy'|'route'|'render', number>>
}

function healthTime(value: string | null) {
  return value ? formatDateTime(value) : 'No signal recorded'
}

function dailyCheckDue(value: string | null) {
  return !value || Date.now() - Date.parse(value) > 26 * 60 * 60_000
}

function WorkerHealth({ health }: { health: Health }) {
  const { queue, lastIssue, lastSuccess, errors } = health
  const issue = lastIssue && (!lastSuccess || Date.parse(lastIssue) > Date.parse(lastSuccess))
  const total = Object.values(errors).reduce((sum, n) => sum + n, 0)
  const { emailAvailable, pushAvailable } = getNotificationDeliveryReadiness()
  const configured = isNotificationSchedulerConfigured()
  return <>
    <SectionCard title="Daily notification worker" bodyClassName="space-y-2 text-sm">
      <p className="font-semibold">Last success · {healthTime(lastSuccess)}</p>
      <p>{queue.due} due · {queue.late} delayed over 26 hours · {queue.expired} expired locks</p>
      <p>Email {emailAvailable ? 'configured' : 'off'} · Push {pushAvailable ? 'configured' : 'off'}</p>
      {(!configured || issue || dailyCheckDue(lastSuccess) || queue.expired > 0 || queue.late > 0) &&
        <p role="status" className="font-medium text-status-rejected">{!configured
          ? 'Verify scheduler credentials and service access.'
          : 'Check the latest cron run, job locks and provider settings before retrying.'}</p>}
      <details>
        <summary className="cursor-pointer py-2 font-medium text-link">Delivery issues</summary>
        <p>Since {formatDateTime(health.since)}, {health.workerIssues} runs had errors or retries and {health.failed} newly queued jobs failed or received negative receipts.</p>
        <p>Latest worker issue · {healthTime(lastIssue)}</p>
      </details>
    </SectionCard>
    <SectionCard title="Server errors" bodyClassName="space-y-2 text-sm">
      <p className="font-semibold">{total} recorded since {formatDateTime(health.since)}</p>
      <p>Page rendering {errors.render ?? 0} · API {errors.route ?? 0} · Actions {errors.action ?? 0} · Proxy {errors.proxy ?? 0}</p>
      <p className="text-ink-muted">Counts include reported Node.js exceptions only. If reporting is interrupted, check application logs for gaps.</p>
    </SectionCard>
  </>
}

export async function OperatorSafety() {
  const { supabase } = await requireAuthenticatedUser()
  const [{ data }, result] = await Promise.all([safetyCenter<Overview>('operator'), supabase.rpc('operations_health')])
  const health = result.data as unknown as Health | null
  if (!data) return <p role="alert">Scanner status and dispute review are unavailable. Reload to retry.</p>
  const { scanner, disputes, activity } = data
  const delayed = !scanner.polled || Date.now() - Date.parse(scanner.polled) > 30 * 60_000
  return <>
    <Link href="/operator/impact" className="inline-flex min-h-11 items-center font-semibold text-link">View university network totals</Link>
    <div className="grid min-w-0 items-start gap-5 lg:grid-cols-2">
      <SectionCard title="Private evidence scanner">
        <p className="font-semibold">{scanner.pending} awaiting checks · {scanner.overdue} waiting over 30 minutes</p>
        <p>{scanner.clean} cleared · {scanner.blocked} blocked</p>
        <p className="mt-3 text-sm">{scanner.polled ? 'Last queue poll ' + formatDateTime(scanner.polled) : 'No queue poll recorded yet.'}</p>
        {health && <p className="mt-2 text-sm">Last completed scan and control checks · {healthTime(health.scanner)}</p>}
        {(delayed || scanner.overdue > 0 || (health && dailyCheckDue(health.scanner))) && <p role="status" className="mt-2 text-sm font-medium text-status-rejected">
          Review the latest scanner run and signature updates in GitHub Actions.
        </p>}
        <p className="mt-3 text-sm text-ink-muted">Counts reflect the latest file versions. A blocked file may have failed inspection.</p>
      </SectionCard>
      {health ? <WorkerHealth health={health}/> : <p role="alert">Worker and server counters are unavailable.</p>}
      <SectionCard title="Recent privileged activity">
        <details>
          <summary className="cursor-pointer py-3 text-sm font-semibold text-link">Review latest actions ({activity.length})</summary>
          <ol>{activity.map((event, i) => <li key={i} className="border-t border-line py-2 text-sm">
            <strong>{event.action}</strong> · {formatDateTime(event.at)} {event.campus && '· ' + event.campus}
          </li>)}</ol>
        </details>
      </SectionCard>
    </div>
    <h2 className="text-xl font-semibold">Open disputes ({disputes.length})</h2>
    {disputes.map(d => <SectionCard key={d.id} title={d.campus || 'University registration'}>
      <p className="text-sm">{d.kind} · {d.stage} · Opened {formatDateTime(d.opened)}</p>
      <p className="text-sm text-ink-muted">Application {d.application}</p>
      <p className="my-4 whitespace-pre-wrap">{d.summary}</p>
      {d.conflict ? <p>An independent reviewer must handle this dispute.</p> :
        <WorkflowForm label="Resolve dispute" action={saveSafety.bind(null, 'resolve', d.id)}>
          <label>Response shared with the applicant<Textarea name="note" minLength={12} maxLength={1200} required/></label>
          <p>Resolving closes this dispute and releases its retention hold. Campus holds and application decisions stay in effect.</p>
        </WorkflowForm>}
    </SectionCard>)}
  </>
}
