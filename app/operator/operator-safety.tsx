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

export async function OperatorSafety() {
  const { data } = await safetyCenter<Overview>('operator')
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
        {(delayed || scanner.overdue > 0) && <p role="status" className="mt-2 text-sm font-medium text-status-rejected">
          Review the latest scanner run and signature updates in GitHub Actions.
        </p>}
        <p className="mt-3 text-sm text-ink-muted">Counts reflect the latest file versions. A blocked file may have failed inspection.</p>
      </SectionCard>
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
