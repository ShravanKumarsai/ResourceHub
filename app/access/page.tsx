import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { ArrowUpRight, GraduationCap, Landmark, Microscope, School } from 'lucide-react'
import { BrandLogo } from '@/components/brand-logo'
import { LogoutButton } from '@/components/auth/logout-actions'
import { PageHeader, SectionCard } from '@/components/page-header'
import { buttonVariants } from '@/components/ui/button'
import { RouteLink as Link } from '@/components/ui/route-link'
import { accessHref, accessIntent, type AccessIntent } from '@/lib/auth/intent'
import { getVerifiedViewer, requireAuthenticatedUser } from '@/lib/auth/server'
import { formatDate, indiaDate } from '@/lib/format'
import { getCampusResources, getDirectory } from '@/lib/resources/campus-queries'
import { getOptionalSupabaseConfig } from '@/lib/supabase/config'
import { ApplicationForm, ReviewActions } from './application-form'
import { applicationStage, kinds, type Mine } from './model'

export const metadata: Metadata = { title: 'My applications' }

const options = {
  student: { icon: GraduationCap, description: 'Verify enrollment at your home institution.' },
  visit: { icon: School, description: 'Ask your college to endorse a visit to another university.' },
  researcher: { icon: Microscope, description: 'Request equipment for an independent research project.' },
  institution: { icon: Landmark, description: 'Verify your university with ResourceHub.' },
}

export default async function ApplicationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const draft = accessIntent(await searchParams)
  if (!getOptionalSupabaseConfig() || !(await getVerifiedViewer()).user) {
    redirect(draft ? accessHref('/login', draft) : '/login')
  }
  const { user, supabase } = await requireAuthenticatedUser()
  const [result, directory, resources] = await Promise.all([
    supabase.rpc('campus_access', { p_action: 'mine', p_data: {} }),
    getDirectory(),
    draft?.kind === 'researcher' || draft?.kind === 'visit' ? getCampusResources() : [],
  ])
  if (result.error || !result.data) throw new Error('Applications could not be loaded')
  const { applications, homes, email } = result.data as unknown as Mine
  const campusNames = new Map(directory.institutions.map(campus => [campus.id, campus.name]))
  const today = indiaDate()

  return <div className="min-h-dvh bg-canvas">
    <header className="bg-navy text-white">
      <div className="container-page flex min-h-16 flex-wrap items-center justify-between gap-2 py-2">
        <BrandLogo light />
        <Link href="/auth/status" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium hover:underline">
          Workspaces <ArrowUpRight className="size-4 text-emphasis" aria-hidden />
        </Link>
      </div>
    </header>
    <main id="main" className="container-page space-y-6 py-6 sm:py-10">
      <PageHeader title="My applications" description={email || user.email}
        actions={<Link href="/universities" className={buttonVariants({ variant: 'outline' })}>Browse universities</Link>} />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          {draft ? (
            <SectionCard title={kinds[draft.kind]} actions={<Link className="text-sm font-medium text-link underline" href="/access">Change application</Link>}>
              <ApplicationForm key={accessHref('/access', draft)} draft={draft} homes={homes} directory={directory}
                resources={resources.map(({ id, institution_id, name }) => ({ id, institution_id, name }))}
                userId={user.id} email={email || user.email || ''} today={today} />
            </SectionCard>
          ) : (
            <SectionCard title="Start an application" bodyClassName="grid gap-3 sm:grid-cols-2">
              {(Object.keys(options) as AccessIntent['kind'][]).map(kind => {
                const { icon: Icon, description } = options[kind]
                return <Link key={kind} href={accessHref('/access', { kind })}
                  className="group rounded-xl border border-line p-4 hover:border-link motion-safe:transition-colors">
                  <div className="mb-4 flex items-center justify-between">
                    <span className="grid size-10 place-items-center rounded-lg bg-navy text-emphasis"><Icon className="size-5" aria-hidden /></span>
                    <ArrowUpRight className="size-4 text-ink-muted motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden />
                  </div>
                  <span className="font-semibold">{kinds[kind]}</span>
                  <p className="mt-1 text-sm leading-5 text-ink-muted">{description}</p>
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
        <SectionCard title="Application history" className="min-w-0" bodyClassName="divide-y divide-line">
          {!applications.length && <p className="text-sm leading-6 text-ink-muted">Once you apply, you can check the review stage, decision and access dates here.</p>}
          {applications.map(request => {
            const title = (request.kind === 'institution' && request.details.name) || (request.institution_id && campusNames.get(request.institution_id)) || 'University'
            const stage = applicationStage(request, today)
            const waiting = request.status === 'pending' || request.status === 'endorsed'
            return <article key={request.id} className="space-y-2 py-5 text-sm wrap-anywhere first:pt-0 last:pb-0">
              <p className="text-xs font-medium text-ink-muted">{kinds[request.kind]} · {formatDate(request.created_at)}</p>
              <h3 className="text-base font-semibold">{title}</h3>
              <span className={`inline-block rounded-md px-2 py-1 text-xs font-medium ${waiting ? 'bg-status-pending-bg text-status-pending' : stage.startsWith('Approved') ? 'bg-status-approved-bg text-status-approved' : 'bg-surface text-ink-muted'}`}>{stage}</span>
              {request.details.project && <p>{request.details.project}</p>}
              {request.resource_id && <Link href={`/resources/${request.resource_id}`} className="block font-medium text-link underline">{request.resource_name || 'View equipment'}</Link>}
              {request.kind !== 'institution' && request.valid_until && <p className="text-ink-muted">{request.valid_from ? formatDate(request.valid_from) + ' – ' : 'Through '}{formatDate(request.valid_until)} IST</p>}
              {stage === 'Expired' && <Link className="inline-flex min-h-11 items-center text-link underline" href={accessHref('/access', {
                kind: request.kind,
                institution: request.institution_id ?? undefined,
                resource: request.resource_id ?? undefined,
              })}>Apply for renewal</Link>}
              {request.kind === 'institution' && request.status === 'approved' && (
                <Link className="inline-flex min-h-11 items-center text-link underline" href="/institution/dashboard">Open administrator workspace</Link>
              )}
              {request.note && <p className="rounded-lg bg-canvas p-3">{request.note}</p>}
              {request.details.proposal && <details>
                <summary className="cursor-pointer font-medium">Project proposal</summary>
                <p className="mt-1 whitespace-pre-wrap text-ink-muted">{request.details.proposal}</p>
              </details>}
              {(waiting || request.document_path) && <ReviewActions id={request.id} document={request.document_path} waiting={waiting} />}
            </article>
          })}
        </SectionCard>
      </div>
      <LogoutButton />
    </main>
  </div>
}
