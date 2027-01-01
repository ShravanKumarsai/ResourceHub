import { MessagesSquare } from 'lucide-react'
import { SectionCard } from '@/components/page-header'
import { RouteLink as Link } from '@/components/ui/route-link'
import { WorkflowForm } from '@/components/app/workflow-form'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { formatDateTime } from '@/lib/format'
import { safetyCenter } from '../security/api'
import { saveSafety } from '../security/actions'

export async function Disputes() {
  const {data} = await safetyCenter<{
  applications: { id: string; name: string | null; kind: string; at: string }[]
  disputes: { id: string; application: string; opened: string; summary: string; resolved: string | null; resolution: string | null }[]
  }>('mine')
  if (!data) return <p role="alert">Disputes unavailable. Verify your account and try again.</p>
  return (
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
  )
}
