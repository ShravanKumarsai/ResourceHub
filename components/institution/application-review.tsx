import { FileDown } from 'lucide-react'
import { reviewStage, type Application } from '@/app/institution/access/model'
import { formatDate, indiaDate } from '@/lib/format'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { CaseHistory } from './case-history'
import { AccessForm } from './access-form'
import { institutionDateTime } from './ist'

export const kindLabels: Record<string, string> = { student: 'Student', visit: 'Visiting student', researcher: 'Researcher' }

export function ApplicationReview({ app, campus, self, names }: {
  app: Application; campus: string; self: string; names: Map<string, string>
}) {
  const stage = reviewStage(app, campus)
  const expired = !!app.valid_until && app.valid_until < indiaDate()
  const details = app.details
  const student = app.kind === 'student'
  const entries = student ? [
    ['Student ID', details.student_id], ['Department', details.department], ['Academic year', details.year],
  ] : [
    ['Home campus', app.home_id && (names.get(app.home_id) ?? app.home_id)],
    ['Host campus', app.institution_id && (names.get(app.institution_id) ?? app.institution_id)],
    ['Equipment', app.resource_name ?? app.resource_id], ['Project', details.project],
    ['Proposal', details.proposal], ['Affiliation', details.affiliation], ['ORCID iD', details.orcid],
    ['Experience', details.experience], ['Funding', details.funding],
  ]
  const status = app.status === 'approved' && expired ? 'expired' :
    app.kind === 'visit' && app.status === 'pending' ? 'awaiting endorsement' : app.status
  return <details className="surface-panel group px-4 text-sm sm:px-5">
    <summary className="cursor-pointer py-4 marker:text-link">
      <span className="font-semibold">{app.display_name || app.email}</span>
      <span className="text-ink-muted"> · {kindLabels[app.kind]} · </span>
      <span className="font-medium text-link">{status}</span>
      <span className="mt-1 block text-xs leading-5 text-ink-muted">
        {app.resource_name || details.department || details.project} · Submitted {institutionDateTime(app.created_at)}
      </span>
    </summary>
    <div className="space-y-4 border-t border-line py-4 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150">
      <dl className="grid gap-2 leading-6 sm:grid-cols-[9rem_1fr]">
        <dt className="text-ink-muted">Contact</dt><dd>{app.email}</dd>
        {entries.filter(([,value]) => value).map(([label, value]) =>
          <div key={label} className="contents">
            <dt className="text-ink-muted">{label}</dt><dd className="whitespace-pre-wrap">{value}</dd>
          </div>)}
        <dt className="text-ink-muted">Access dates</dt>
        <dd>{app.valid_from && formatDate(app.valid_from) + ' – '}{app.valid_until ? formatDate(app.valid_until) : 'No end date'} IST</dd>
        {app.note && <><dt className="text-ink-muted">Review note</dt><dd>{app.note}</dd></>}
      </dl>
      {student && <p className="rounded-lg bg-canvas p-3 leading-6">{app.roster_match
        ? 'Matches the enrollment roster. Check the department and graduation date before approving.'
        : 'No matching roster entry. Confirm the student’s enrollment with the registrar.'}</p>}
      {app.document_path && <a href={'/institution/access/document?application=' + app.id} rel="noreferrer" target="_blank"
        className="inline-flex min-h-11 items-center gap-2 font-medium text-link underline">
        <FileDown className="size-4" aria-hidden /> Download supporting PDF
      </a>}
      <CaseHistory application={app} />
      {app.independent && stage !== 'revoke' ? <p>Another administrator must decide this appeal.</p> :
        stage && app.user_id === self ? <p className="text-ink-muted">Another administrator must review your request.</p> :
        stage && !(expired && stage === 'revoke') && <AccessForm campus={campus} action="review" id={app.id}
          danger={stage === 'revoke'} label={stage === 'revoke' ? 'Revoke access' : 'Save decision'}>
          {stage === 'revoke' ? <>
            <input type="hidden" name="decision" value="revoke" />
            <p className="text-status-rejected">Check upcoming bookings before revoking access. Contact the equipment manager if a reservation needs to change.</p>
            {!!app.at_risk?.length && <ul className="rounded-lg bg-canvas p-3">
              {app.at_risk.map(b => <li key={b.id}>{b.name} · {institutionDateTime(b.starts_at)}</li>)}
            </ul>}
          </> : <label className="block">Decision
            <NativeSelect name="decision" required defaultValue="" className="mt-1 h-11">
              <option value="" disabled>Choose a decision</option>
              {!expired && <option value={stage}>{stage === 'endorse' ? 'Endorse for host review' :
                student ? 'Approve enrollment' : 'Approve equipment access'}</option>}
              <option value="correct">Request a correction</option>
              <option value="reject">Reject application</option>
            </NativeSelect>
          </label>}
          <label className="block">Note to applicant{stage === 'revoke' ? '' : ' (required for corrections or rejection)'}
            <Textarea name="note" className="mt-1" required={stage === 'revoke'} maxLength={500} />
          </label>
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" name="confirmed" required className="size-5 shrink-0 accent-teal" />
            {stage === 'revoke' ? 'I confirm this revocation.' : 'I verified the applicant’s details and reviewed my decision.'}
          </label>
        </AccessForm>}
    </div>
  </details>
}
