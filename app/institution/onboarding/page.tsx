import { CircleCheck, CircleDashed } from 'lucide-react'
import { CampusProfile } from '@/components/institution/campus-management'
import { RosterUpload } from '@/components/institution/access-form'
import { PageHeader, SectionCard } from '@/components/page-header'
import { WorkflowForm } from '@/components/app/workflow-form'
import { RouteLink as Link } from '@/components/ui/route-link'
import { buttonVariants } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { formatDate, formatDateTime, indiaDate } from '@/lib/format'
import { getDirectory, getCampusResources, getResearchDirectory } from '@/lib/resources/campus-queries'
import { modes } from '@/lib/resources/campus'
import { accessContext } from '../access/context'
import { configure } from './actions'
import { InviteForm } from './invite-form'

export const metadata = { title: 'University setup' }
type Snapshot = {
  managers: number
  invites: { id: string; kind: string; email: string; expires: string }[]
  enrollment: {
    email: string
    department: string
    year: string | null
    graduation: string | null
    expires: string | null
  }[]
}
const href = (step: number) => '/institution/onboarding?step=' + step
const link = 'inline-flex min-h-11 items-center font-medium text-link underline'
export default async function Onboarding({
  searchParams,
}: {
  searchParams: Promise<{ step?: string; year?: string }>
}) {
  const session = await accessContext()
  if (!session)
    return (
      <Link className={link} href="/institution/access">
        Verify your authenticator to set up your campus
      </Link>
    )
  const campus = session.institution.id
  const [query, directory, research, resources, result] = await Promise.all([
    searchParams,
    getDirectory().catch(() => null),
    getResearchDirectory().catch(() => null),
    getCampusResources(campus).catch(() => null),
    session.supabase.rpc('campus_setup', { p_action: 'snapshot', p_data: { campus } }),
  ])
  const profile = directory?.institutions.find((c) => c.id === campus)
  if (!directory || !profile || !research || !resources || !result.data)
    return <p role="alert">Campus setup is unavailable. Check your access and try again.</p>
  const { managers, invites, enrollment } = result.data as unknown as Snapshot
  const brand = research.brands.find((b) => b.institution_id === campus)
  const labs = research.labs.filter((l) => l.institution_id === campus)
  const methods = new Map(research.capabilities.map((c) => [c.resource_id, c]))
  const policies = new Map(directory.policies.map((p) => [p.resource_id, p]))
  const today = indiaDate()
  const horizon = indiaDate(Date.now() + 30 * 86400000)
  const steps: [string, boolean][] = [
    ['Verification', Boolean(profile.domain && profile.support_email)],
    ['Profile', Boolean(brand && profile.departments.length)],
    ['People', Boolean(managers && enrollment.length)],
    ['Laboratories', labs.length > 0],
    ['Equipment', !!resources.length && resources.every((r) => methods.has(r.id))],
    ['Launch', false],
  ]
  const step = /^[1-6]$/.test(query.step ?? '') ? Number(query.step) : steps.findIndex((s) => !s[1]) + 1
  const years = [...new Set(enrollment.map((r) => r.year).filter(Boolean))].sort()
  const records = enrollment.filter((r) => !query.year || query.year === r.year)
  return (
    <div className="space-y-5 wrap-anywhere" key={campus}>
      <PageHeader
        title="University setup"
        description={profile.name + ' · Step ' + step + ' of 6'}
        actions={
          <Link href={'/universities/' + profile.slug} className={buttonVariants({ variant: 'outline' })}>
            View campus page
          </Link>
        }
      />
      <nav aria-label="Setup steps" className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3 xl:grid-cols-6">
        {steps.map(([label, done], i) => {
          const Icon = done ? CircleCheck : CircleDashed
          return (
            <Link
              key={label}
              href={href(i + 1)}
              aria-current={step === i + 1 ? 'step' : undefined}
              className="flex items-center gap-2 rounded-lg border border-line bg-surface p-3 hover:border-action aria-[current]:bg-navy aria-[current]:text-white"
            >
              <Icon size={17} className="shrink-0" aria-hidden />
              <span className="sr-only">{done ? 'Ready' : 'Review'}</span>
              {label}
            </Link>
          )
        })}
      </nav>
      {step === 1 && (
        <SectionCard title="Verify your university" bodyClassName="space-y-3">
          <p>
            {profile.domain
              ? 'Verified domain · ' + profile.domain
              : 'Ask the ResourceHub operator for an independent registrar and domain check.'}
          </p>
          <p>
            {profile.support_email || 'Add your university support address.'} · {profile.review_days ?? 5} day
            review target
          </p>
          <Link href="/institution/settings" className={link}>
            Edit support, booking rules and staff sign-in policy
          </Link>
          <p>Use the campus readiness checklist to confirm a backup administrator has two-step verification.</p>
          <Link href="/institution/pilot" className={link}>
            Review administrator coverage
          </Link>
        </SectionCard>
      )}
      {step === 2 && (
        <div className="grid items-start gap-4 xl:grid-cols-2">
          <CampusProfile campus={profile} />
          <SectionCard
            title="Campus identity"
            description="Use the campus entrance for the public map. Leave both coordinates empty to remove the pin."
          >
            <WorkflowForm action={configure.bind(null, campus, 'brand')} label="Publish identity">
              <label>
                Tagline
                <Input name="motto" maxLength={160} defaultValue={brand?.motto} />
              </label>
              <label>
                Accent
                <NativeSelect name="accent" defaultValue={brand?.accent}>
                  {['orange', 'blue', 'green', 'purple'].map((color) => (
                    <option key={color}>{color}</option>
                  ))}
                </NativeSelect>
              </label>
              <label>
                Latitude
                <Input
                  type="number"
                  name="latitude"
                  step="0.000001"
                  min={-90}
                  max={90}
                  defaultValue={brand?.latitude ?? ''}
                />
              </label>
              <label>
                Longitude
                <Input
                  type="number"
                  name="longitude"
                  step="0.000001"
                  min={-180}
                  max={180}
                  defaultValue={brand?.longitude ?? ''}
                />
              </label>
            </WorkflowForm>
          </SectionCard>
        </div>
      )}
      {step === 3 && (
        <>
          <div className="grid items-start gap-4 xl:grid-cols-2">
            <SectionCard
              title="Import enrollment"
              description="Enter the expected graduation or last enrollment date in valid_until."
            >
              <RosterUpload campus={campus} />
              <Link className={link} href="/institution/access?view=roster">
                Manage individual entries
              </Link>
            </SectionCard>
            <SectionCard title="Invite students and staff" description={managers + ' active resource managers'}>
              <InviteForm campus={campus} />
              {invites.map((i) => (
                <details className="border-b border-line py-3 text-sm" key={i.id}>
                  <summary className="cursor-pointer">
                    {i.email} · {i.kind === 'student' ? 'Student' : 'Manager'} · Ends {formatDateTime(i.expires)}
                  </summary>
                  <WorkflowForm action={configure.bind(null, campus, 'revoke')} danger label="Revoke invitation">
                    <input type="hidden" name="id" value={i.id} />
                  </WorkflowForm>
                </details>
              ))}
            </SectionCard>
          </div>
          <SectionCard
            title="Academic years and renewals"
            description="Enrollment dates and approved access are tracked separately. Review renewals within 30 days."
          >
            <form className="flex flex-wrap items-end gap-3" action="/institution/onboarding">
              <input type="hidden" name="step" value="3" />
              <label className="text-sm">
                Academic year
                <NativeSelect name="year" defaultValue={query.year}>
                  <option value="">All years</option>
                  {years.map((y) => (
                    <option key={y}>{y}</option>
                  ))}
                </NativeSelect>
              </label>
              <button className={buttonVariants({ variant: 'outline' })}>Filter</button>
              <Link href="/institution/access?view=grants" className={link}>
                Review access
              </Link>
            </form>
            <ul className="mt-4 max-h-96 divide-y divide-line overflow-auto text-sm">
              {records.map((r, i) => (
                <li key={i} className="grid gap-2 py-3 lg:grid-cols-3">
                  <span>
                    {r.email} · {r.department}
                    {r.year && ' · ' + r.year}
                  </span>
                  <span>{r.graduation ? 'Enrollment ends ' + formatDate(r.graduation) : 'No roster entry'}</span>
                  <strong>
                    {!r.expires
                      ? 'No grant'
                      : r.expires < today
                        ? 'Access expired'
                        : 'Access through ' + formatDate(r.expires)}
                    {((r.expires && r.expires >= today && r.expires <= horizon) ||
                      (r.graduation && r.graduation >= today && r.graduation <= horizon)) &&
                      ' · Due soon'}
                    {r.expires && (!r.graduation || r.graduation < r.expires) && ' · Check grant'}
                  </strong>
                </li>
              ))}
            </ul>
            {!records.length && <p>No matching enrollment records.</p>}
          </SectionCard>
        </>
      )}
      {step === 4 && (
        <SectionCard
          title="Laboratory profiles"
          description="Publish a public service contact or team name. Check that you have permission to share these details."
        >
          {!profile.departments.length ? (
            <Link className={link} href={href(2)}>
              Add a department first
            </Link>
          ) : (
            [...labs, null].map((l) => (
              <details open={!l} key={l?.id ?? 'add'} className="border-b border-line py-3">
                <summary className="cursor-pointer py-2 font-semibold">
                  {l ? l.department + ' · ' + l.name : 'New laboratory'}
                </summary>
                <WorkflowForm action={configure.bind(null, campus, 'lab')} label="Publish verified profile">
                  {l && <input type="hidden" name="id" value={l.id} />}
                  <label>
                    Department
                    <NativeSelect required name="department" defaultValue={l?.department}>
                      {profile.departments.map((d) => (
                        <option key={d}>{d}</option>
                      ))}
                    </NativeSelect>
                  </label>
                  <label>
                    Laboratory
                    <Input name="name" defaultValue={l?.name} required maxLength={120} />
                  </label>
                  <label>
                    Available services
                    <Textarea name="services" defaultValue={l?.services} required maxLength={800} />
                  </label>
                  <label>
                    Operators or help desk
                    <Input name="operators" defaultValue={l?.operators} required maxLength={240} />
                  </label>
                  <label>
                    Certifications
                    <Input name="certifications" defaultValue={l?.certifications} maxLength={300} />
                  </label>
                  <label>
                    Visitor instructions
                    <Textarea name="instructions" defaultValue={l?.instructions} maxLength={800} />
                  </label>
                  <label className="!flex items-center">
                    <input name="attest" type="checkbox" required value="yes" /> I verified the details for
                    publication.
                  </label>
                </WorkflowForm>
                {l && (
                  <WorkflowForm
                    danger
                    action={configure.bind(null, campus, 'unpublish')}
                    label="Unpublish laboratory"
                  >
                    <input type="hidden" name="id" value={l.id} />
                    <label className="!flex items-center">
                      <input type="checkbox" required /> Also clear its published capabilities. Equipment stays
                      listed.
                    </label>
                  </WorkflowForm>
                )}
              </details>
            ))
          )}
        </SectionCard>
      )}
      {step === 5 && (
        <SectionCard
          title="Match equipment to labs"
          description="Resource managers publish listings and set eligibility and rates in their workspace."
        >
          <Link href="/institution/dashboard" className={link}>
            Review manager requests
          </Link>
          {!resources.length && <p>No published equipment yet. Ask a manager to create a listing.</p>}
          {resources.map((r) => {
            const item = methods.get(r.id)
            return (
              <details key={r.id} className="border-t border-line">
                <summary className="cursor-pointer py-4">
                  {r.name} · {modes[policies.get(r.id)?.mode ?? 'internal']} · {item?.method || 'Unassigned'}
                </summary>
                <WorkflowForm action={configure.bind(null, campus, 'equipment')} label="Save capabilities">
                  <input type="hidden" name="id" value={r.id} />
                  <label>
                    Laboratory
                    <NativeSelect name="lab" defaultValue={item?.lab_id}>
                      <option value="">Unassigned · clear capabilities</option>
                      {labs.map((l) => (
                        <option value={l.id} key={l.id}>
                          {l.department} · {l.name}
                        </option>
                      ))}
                    </NativeSelect>
                  </label>
                  <label>
                    Testing method (required for a laboratory)
                    <Input name="method" maxLength={240} defaultValue={item?.method} />
                  </label>
                  <label>
                    Compatible samples
                    <Input name="samples" maxLength={300} defaultValue={item?.samples} />
                  </label>
                  <label>
                    Precision and units
                    <Input name="resolution" maxLength={200} defaultValue={item?.resolution} />
                  </label>
                </WorkflowForm>
              </details>
            )
          })}
        </SectionCard>
      )}
      {step === 6 && (
        <SectionCard title="Check your launch" bodyClassName="grid gap-2">
          <p>
            {resources.length} published resources · {labs.length} verified laboratories · {managers} active
            managers
          </p>
          <Link className={link} href={'/discover?campus=' + campus}>
            Preview research listings
          </Link>
          <Link className={link} href="/institution/pilot">
            Check pilot readiness and delegate reviews
          </Link>
          <Link className={link} href="/institution/access">
            Review access applications
          </Link>
        </SectionCard>
      )}
      <div className="flex gap-3">
        {step > 1 && (
          <Link href={href(step - 1)} className={buttonVariants({ variant: 'outline' })}>
            Back
          </Link>
        )}
        {step < 6 && (
          <Link href={href(step + 1)} className={buttonVariants()}>
            Next step
          </Link>
        )}
      </div>
    </div>
  )
}
