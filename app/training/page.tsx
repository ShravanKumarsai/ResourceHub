import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { SectionCard } from '@/components/page-header'
import { WorkflowForm } from '@/components/app/workflow-form'
import { RouteLink as Link } from '@/components/ui/route-link'
import { formatDateTime } from '@/lib/format'
import { Workspace } from '../equipment/workspace'
import { saveSafety } from '../equipment/actions'

export const metadata = { title: 'Training passport' }
type Training = {
  name: string
  owner: boolean
  admin: boolean
  student: boolean
  training: string[]
  safety: string[]
  sop?: { instructions: string; revision: number; published: string; video?: string; question: string }
  required: boolean
  qualified: boolean
  passed: boolean
  status?: string
  expiry?: string
  recognized?: string
  partners: { id: string; title: string; accepted: boolean }[]
  reviews: { member: string; name: string; status: string; expiry?: string; passed: boolean }[]
}

export default async function TrainingPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  return <Workspace area="training" id={(await searchParams).id} details={detail} />
}

function detail(d: Training, id: string) {
  const save = (action: string) => saveSafety.bind(null, id, action)
  const sop = d.sop
  const ready = d.training.some((s) => s.trim()) && d.safety.some((s) => s.trim())
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <div className="min-w-0 space-y-5">
        {d.student && (
          <SectionCard title="My qualification" bodyClassName="space-y-3 text-sm">
            <p className="font-semibold">
              {!d.required
                ? 'No qualification required'
                : d.qualified
                  ? 'Training complete'
                  : 'Training incomplete'}
            </p>
            {d.required && (
              <>
                <p>
                  Practical assessment · {d.status || 'No local assessment'}{' '}
                  {d.expiry && ' · ' + formatDateTime(d.expiry)}
                </p>
                {d.recognized && (
                  <p>
                    Partner qualification recognized until {formatDateTime(d.recognized)}.{' '}
                    {!d.passed && 'Complete the local safety check before booking.'}
                  </p>
                )}
                {!d.passed && (
                  <p>
                    <a className="text-link underline" href="#procedure">
                      Complete safety procedure {sop?.revision}
                    </a>{' '}
                    before approval or collection.
                  </p>
                )}
                {!ready && <p>The manager must publish training and safety instructions first.</p>}
                {ready && d.passed && !d.qualified && !d.owner && d.status !== 'pending' && (
                  <WorkflowForm action={save('request')} label="Request practical assessment">
                    <p>
                      Arrange an in-person demonstration with the resource manager. After a decline, wait an hour
                      before reapplying.
                    </p>
                  </WorkflowForm>
                )}
                {d.status === 'pending' && <p>Ask the manager to verify your in-person demonstration.</p>}
              </>
            )}
            <Link className="block text-link underline" href={'/student/explore/' + id}>
              Check booking availability
            </Link>
          </SectionCard>
        )}
        <SectionCard title="Training & precautions" bodyClassName="space-y-2 text-sm">
          {[...d.training, ...d.safety].map((item, index) => (
            <p key={index}>{item}</p>
          ))}
          {!ready && <p>Contact campus staff for missing instructions.</p>}
          {d.owner && (
            <Link className="block text-link underline" href={'/owner/resources/' + id}>
              Edit resource instructions
            </Link>
          )}
        </SectionCard>
        {sop && (
          <div id="procedure" className="scroll-mt-4">
            <SectionCard
              title={'Safety procedure · v' + sop.revision}
              description={'Published ' + formatDateTime(sop.published)}
              bodyClassName="space-y-4 text-sm"
            >
              <p className="whitespace-pre-line leading-6">{sop.instructions}</p>
              {sop.video && (
                <a
                  className="block text-link underline"
                  href={sop.video}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Watch training video on {new URL(sop.video).hostname} (new tab)
                </a>
              )}
              {d.student &&
                (d.passed ? (
                  <strong>Safety check passed and procedure acknowledged</strong>
                ) : (
                  <WorkflowForm key={sop.revision} action={save('pass')} label="Check answer and acknowledge">
                    <input type="hidden" name="revision" value={sop.revision} />
                    <label>
                      {sop.question}
                      <Input required name="answer" maxLength={120} autoComplete="off" />
                    </label>
                    <label className="grid-cols-[auto_1fr] items-center">
                      <input type="checkbox" name="confirm" value="yes" required />I have read and will follow
                      version {sop.revision}.
                    </label>
                  </WorkflowForm>
                ))}
            </SectionCard>
          </div>
        )}
      </div>
      <div className="min-w-0 space-y-5">
        {d.owner && (
          <>
            <SectionCard title="Practical assessments" bodyClassName="space-y-4 text-sm">
              {!d.reviews.length && <p>No requests yet.</p>}
              {d.reviews.map((r) => (
                <article key={r.member} className="space-y-3 border-b border-line pb-4">
                  <h3 className="font-semibold">
                    {r.name || 'Trainee'} · {r.status}
                  </h3>
                  <p>Membership {r.member}</p>
                  {r.expiry && <p>Expiry · {formatDateTime(r.expiry)}</p>}
                  {!r.passed ? (
                    <p>Latest safety check incomplete.</p>
                  ) : (
                    ready && (
                      <WorkflowForm action={save('verify')} label="Verify practical assessment">
                        <input type="hidden" name="member" value={r.member} />
                        <label>
                          Expiry within two years (IST)
                          <Input type="datetime-local" name="until" required />
                        </label>
                        <label className="grid-cols-[auto_1fr] items-center">
                          <input type="checkbox" name="confirm" value="yes" required />I verified this member’s
                          identity and observed safe operation in person.
                        </label>
                      </WorkflowForm>
                    )
                  )}
                  {r.status !== 'declined' && (
                    <WorkflowForm
                      action={save('decline')}
                      label={r.status === 'verified' ? 'Revoke qualification' : 'Decline request'}
                      danger
                    >
                      <input type="hidden" name="member" value={r.member} />
                    </WorkflowForm>
                  )}
                </article>
              ))}
            </SectionCard>
            {ready && (
              <SectionCard
                title="Publish safety procedure"
                description="Publishing permanently requires practical verification. Each revision requires a fresh quiz and acknowledgement, including for existing bookings."
              >
                <WorkflowForm
                  key={sop?.revision}
                  action={save('publish')}
                  label={'Publish version ' + ((sop?.revision ?? 0) + 1)}
                >
                  <input type="hidden" name="revision" value={sop?.revision ?? 0} />
                  <label>
                    Standard operating procedure
                    <Textarea
                      name="note"
                      rows={7}
                      defaultValue={sop?.instructions}
                      required
                      minLength={20}
                      maxLength={6000}
                    />
                  </label>
                  <label>
                    Training video (HTTPS, optional)
                    <Input type="url" name="video" maxLength={500} defaultValue={sop?.video ?? ''} />
                  </label>
                  <label>
                    Short safety question
                    <Input name="question" required minLength={10} maxLength={300} defaultValue={sop?.question} />
                  </label>
                  <label>
                    Expected answer (case insensitive)
                    <Input name="answer" required maxLength={120} autoComplete="off" />
                  </label>
                </WorkflowForm>
              </SectionCard>
            )}
          </>
        )}
        {d.admin && (
          <SectionCard
            title="Partner certifications"
            description="Accept an equivalent practical assessment for this unit. Local safety checks, campus access and session expiry still apply. Requires two-step verification."
            bodyClassName="space-y-4"
          >
            {!sop && <p className="text-sm">The manager must publish a local procedure first.</p>}
            {!d.partners.length && <p className="text-sm">No partner equipment available.</p>}
            {d.partners.map((p) => (
              <article key={p.id} className="space-y-2 border-b border-line pb-4">
                <Link href={'/resources/' + p.id} className="text-sm font-semibold text-link underline">
                  {p.title}
                </Link>
                {(sop || p.accepted) && (
                  <WorkflowForm
                    action={save(p.accepted ? 'withdraw' : 'recognize')}
                    label={p.accepted ? 'Withdraw recognition' : 'Recognize qualification'}
                    danger={p.accepted}
                  >
                    <input type="hidden" name="source" value={p.id} />
                  </WorkflowForm>
                )}
              </article>
            ))}
          </SectionCard>
        )}
      </div>
    </div>
  )
}
