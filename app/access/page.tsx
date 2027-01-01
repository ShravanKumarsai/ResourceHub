import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { ArrowRight, GraduationCap, Landmark, Microscope, School } from 'lucide-react'
import { ToolWorkspace } from '@/components/app/tool-workspace'
import { PageHeader, SectionCard } from '@/components/page-header'
import { buttonVariants } from '@/components/ui/button'
import { RouteLink as Link } from '@/components/ui/route-link'
import { accessHref, accessIntent, type AccessIntent } from '@/lib/auth/intent'
import { getVerifiedViewer, requireAuthenticatedUser } from '@/lib/auth/server'
import { formatDate, indiaDate } from '@/lib/format'
import type { Directory } from '@/lib/resources/campus'
import { isUuid } from '@/lib/auth/access'
import { CaseHistory } from '@/components/institution/case-history'
import { institutionDateTime } from '@/components/institution/ist'
import { getOptionalSupabaseConfig } from '@/lib/supabase/config'
import { ApplicationForm, DiscardDraft, ReviewActions } from './application-form'
import { applicationStage, kinds, renewalStart, type Mine, type Initial } from './model'

export const metadata: Metadata = { title: 'My applications' }

const options = {
  student: { icon: GraduationCap, description: 'I study here and need my college to verify my enrollment.' },
  visit: { icon: School, description: 'I study elsewhere and need my college to endorse a visit.' },
  researcher: { icon: Microscope, description: 'I need equipment for an independent research project.' },
  institution: { icon: Landmark, description: 'I represent a university that needs to join ResourceHub.' },
}

export default async function ApplicationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams
  const draft = query.case ? undefined : accessIntent(query)
  const target = query.case ?? query.edit ?? query.renew
  const id = isUuid(target) ? target : undefined
  const projectId = isUuid(query.projectId) ? query.projectId : undefined
  const page = Math.max(1, Math.min(1000000, Number.isSafeInteger(Number(query.page)) ? Number(query.page) : 1))
  if (!getOptionalSupabaseConfig() || !(await getVerifiedViewer()).user) {
    // Keep only a UUID across sign-in. The database resolves the actual kind
    // and campus for this account. Never trust a client-supplied case type.
    if (id) redirect(accessHref('/login', { kind: draft?.kind ?? 'student', case: id }))
    redirect(draft ? accessHref('/login', draft) : '/login')
  }
  const { user, supabase } = await requireAuthenticatedUser()
  const [result, listing, project] = await Promise.all([
    supabase.rpc('case_workflow', { p_action: 'mine', p_data: { page, id } }),
    supabase.rpc('case_workflow', { p_action: 'directory', p_data: {} }),
    draft?.kind === 'researcher' && !id && !query.resume
      ? supabase.rpc('research_hub', { p_action: 'prefill', p_data: { id: projectId } }) : null,
  ])
  if (result.error || !result.data || !listing.data) throw new Error('Applications could not be loaded')
  const { applications, homes, email, drafts, count } = result.data as unknown as Mine
  const directory = listing.data as unknown as Directory
  const campusNames = new Map(directory.institutions.map(campus => [campus.id, campus.name]))
  const today = indiaDate()
  const soon = new Date(Date.parse(today) + 14 * 86_400_000).toISOString().slice(0, 10)
  const selected = applications.find(a => a.id === id && a.kind === draft?.kind)
  const correction = selected?.status === 'correction' && query.edit === id ? selected : undefined
  const renewal = selected?.status === 'approved' && query.renew === id && selected.valid_until ? selected : undefined
  const saved = drafts.find(item => item.kind === draft?.kind)
  const initial: Initial | undefined = correction ?? (renewal ? {
    ...renewal, valid_from: renewalStart(renewal.valid_until!, today), valid_until: null,
  } : query.resume ? saved : project?.data ? {
    details: { ...project.data as Initial['details'], project_id: projectId },
  } : undefined)
  const pages = Math.ceil(count / 15)
  if (!id && page > Math.max(1, pages)) redirect('/access?page=' + Math.max(1, pages))

  return <ToolWorkspace area="Applications">
      <PageHeader title="My applications" description={draft ? 'Complete the form and submit it for review. A saved draft stays private until you submit.' :
        'Apply to a university, return to a saved draft or check what a reviewer needs from you.'}
        actions={<Link href="/universities" className={buttonVariants({ variant: 'outline' })}>Browse universities</Link>} />
      {!draft && !id && !!(drafts.length || count) && <nav aria-label="Application tasks" className="flex flex-wrap gap-x-6 border-y border-line text-sm font-medium text-link [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a:hover]:underline">
        <a href="#history">Submitted ({count})</a>
        {!!drafts.length && <a href="#drafts">Drafts ({drafts.length})</a>}
        <a href="#apply">Start an application</a>
      </nav>}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          {!!drafts.length && <SectionCard id="drafts" title="Private drafts" bodyClassName="space-y-3">
            {drafts.map(item => <div key={item.kind} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <Link href={accessHref('/access', { kind: item.kind }) + '&resume=1'} className="font-medium text-link underline">
                Resume {kinds[item.kind].toLowerCase()}
              </Link>
              <span className="text-xs text-ink-muted">{institutionDateTime(item.updated_at)}</span>
              <DiscardDraft kind={item.kind} />
            </div>)}
          </SectionCard>}
          {draft && ((query.edit && !correction) || (query.renew && !renewal) || (query.resume && !saved)) ?
            <p role="status">This application has changed. <Link className="text-link underline" href="/access">View all applications</Link></p> : draft ? (
            <SectionCard title={kinds[draft.kind]} description={email || user.email} actions={<Link className="text-sm font-medium text-link underline" href="/access">Change application</Link>}>
              {correction && <p className="mb-4 rounded-lg bg-canvas p-3 text-sm">Requested changes · {correction.note}</p>}
              {renewal && <p className="mb-4 text-sm">Review your previous details, choose new dates and attach any updated evidence.</p>}
              {projectId && project?.error && <p role="alert">Project details could not be loaded. Check your project access before submitting.</p>}
              <ApplicationForm key={[accessHref('/access', draft), query.edit, query.renew, query.resume, projectId].join(':')}
                draftVersion={saved?.updated_at ?? null} resume={!!query.resume}
                draft={{ ...draft, institution: initial?.institution_id ?? draft.institution, resource: initial?.resource_id ?? draft.resource }}
                homes={homes} directory={directory} initial={initial} correction={correction?.id}
                userId={user.id} email={email || user.email || ''} today={today} />
            </SectionCard>
          ) : (
            <SectionCard id="apply" title="Start an application" description="Choose the situation that fits you." bodyClassName="divide-y divide-line px-4 py-1">
              {(Object.keys(options) as AccessIntent['kind'][]).map(kind => {
                const { icon: Icon, description } = options[kind]
                return <Link key={kind} href={accessHref('/access', { kind })}
                  className="group flex min-h-16 items-center gap-3 py-4 hover:text-link motion-safe:transition-colors">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-teal-soft text-link group-hover:bg-navy group-hover:text-emphasis"><Icon className="size-5" aria-hidden /></span>
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold">{kinds[kind]}</span>
                    <span className="mt-0.5 block text-sm leading-5 text-ink-muted">{kind === 'visit' && !homes.length ? 'Verify enrollment at your college first, then apply to visit another university.' : description}</span>
                  </span>
                  <ArrowRight className="size-4 shrink-0 text-link motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden />
                </Link>
              })}
            </SectionCard>
          )}
          {!!homes.length && <SectionCard title="My home institutions" bodyClassName="space-y-2">
            {homes.map(home => <p key={home.id} className="flex items-center gap-2 text-sm font-medium wrap-anywhere">
              <GraduationCap className="size-4 shrink-0 text-link" aria-hidden /> {home.name}
            </p>)}
            <Link className="inline-flex min-h-11 items-center text-sm font-medium text-link underline" href="/student/dashboard">Open student dashboard</Link>
          </SectionCard>}
        </div>
        <SectionCard id="history" title="Application history" className={!draft && (id || page > 1 || applications.some(a => a.status === 'correction')) ? 'order-first' : ''} bodyClassName="divide-y divide-line">
          {id && <Link href="/access" className="inline-flex min-h-11 items-center text-sm font-medium text-link underline">All applications</Link>}
          {!applications.length && id && <p role="status">Application unavailable for this account.</p>}
          {!applications.length && !id && <p className="text-sm leading-6 text-ink-muted">Once you apply, you can check the review stage, decision and access dates here.</p>}
          {applications.map(request => {
            const title = (request.kind === 'institution' && request.details.name) || (request.institution_id && campusNames.get(request.institution_id)) || 'University'
            const stage = applicationStage(request, today)
            const waiting = request.status === 'pending' || request.status === 'endorsed'
            const reviewer = directory.institutions.find(c => c.id === (
              request.kind === 'visit' && request.status === 'pending' ? request.home_id : request.institution_id))
            const editable = request.status === 'correction'
            const canRenew = request.kind !== 'institution' && request.status === 'approved' && request.valid_until && request.valid_until <= soon
            return <article id={'application-' + request.id} key={request.id} className="scroll-mt-24 space-y-2 py-5 text-sm wrap-anywhere first:pt-0 last:pb-0">
              <p className="text-xs font-medium text-ink-muted">{kinds[request.kind]} · {formatDate(request.created_at)}</p>
              <h3 className="text-base font-semibold">{title}</h3>
              <span className={`inline-block rounded-md px-2 py-1 text-xs font-medium ${waiting || editable ? 'bg-status-pending-bg text-status-pending' : stage.startsWith('Approved') ? 'bg-status-approved-bg text-status-approved' : 'bg-surface text-ink-muted'}`}>{stage}</span>
              {request.details.project && <p>{request.details.project}</p>}
              {request.resource_id && <Link href={`/resources/${request.resource_id}`} className="block font-medium text-link underline">{request.resource_name || 'View equipment'}</Link>}
              {request.kind !== 'institution' && request.valid_until && <p className="text-ink-muted">{request.valid_from ? formatDate(request.valid_from) + ' – ' : 'Through '}{formatDate(request.valid_until)} IST</p>}
              {reviewer && <p className="text-ink-muted">
                {waiting ? 'Next review' : 'Contact'} · {reviewer.name}
                {waiting && reviewer.review_days ? ' · Typically within ' + reviewer.review_days + ' days' : ''}
                {reviewer.support_email && <> · <a className="text-link underline" href={'mailto:' + reviewer.support_email}>{reviewer.support_email}</a></>}
              </p>}
              {request.status === 'approved' && stage !== 'Expired' && request.resource_id &&
                <p>{request.training ? 'Training required. Contact the lab to arrange clearance.' :
                  stage === 'Approved' ? 'Access granted. Check available booking times.' : 'Booking access starts on the first approved day.'}</p>}
              {stage === 'Approved' && request.resource_id && <Link className="inline-flex min-h-11 items-center gap-1 text-link underline"
                href={request.training ? '/training?id=' + request.resource_id : '/resources/' + request.resource_id + '#schedule'}>
                {request.training ? 'Check training requirements' : 'Check availability'} <ArrowRight className="size-4" aria-hidden/>
              </Link>}
              {!!request.at_risk?.length && <div className="space-y-1 rounded-lg bg-status-pending-bg p-3">
                <p className="font-medium">Check access for these bookings</p>
                {request.at_risk.map(b => <p key={b.id}>{b.name} · {institutionDateTime(b.starts_at)}</p>)}
                <Link href="/student/bookings" className="inline-flex min-h-11 items-center text-link underline">Review bookings</Link>
              </div>}
              {(editable || canRenew) && <Link className={buttonVariants({ variant: 'outline' })}
                href={accessHref('/access', { kind: request.kind }) + (editable ? '&edit=' : '&renew=') + request.id}>
                {editable ? 'Edit application' : 'Apply for renewal'}
              </Link>}
              {request.kind === 'institution' && request.status === 'approved' && (
                <Link className="inline-flex min-h-11 items-center text-link underline" href="/institution/dashboard">Open administrator workspace</Link>
              )}
              {request.note && <p className="rounded-lg bg-canvas p-3">{request.note}</p>}
              {request.details.proposal && <details>
                <summary className="cursor-pointer font-medium">Project proposal</summary>
                <p className="mt-1 whitespace-pre-wrap text-ink-muted">{request.details.proposal}</p>
              </details>}
              <CaseHistory application={request} />
              {(waiting || editable || request.document_path || request.appeal_by) && <ReviewActions id={request.id}
                document={request.document_path} waiting={waiting || editable} correction={editable} appealBy={request.appeal_by} />}
            </article>
          })}
          {!id && pages > 1 && <nav aria-label="Application history" className="flex flex-wrap items-center gap-3 py-3 text-sm">
            {page > 1 && <Link className="text-link underline" href={'/access?page=' + (page - 1)}>Previous</Link>}
            Page {page} of {pages}
            {page < pages && <Link className="text-link underline" href={'/access?page=' + (page + 1)}>Next</Link>}
          </nav>}
        </SectionCard>
      </div>
  </ToolWorkspace>
}
