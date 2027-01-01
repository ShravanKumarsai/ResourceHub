import { CircleCheck, CircleDashed, ShieldCheck } from 'lucide-react'
import Link from 'next/link'
import { getCampusResources, getDirectory } from '@/lib/resources/campus-queries'
import { campusSetup, publicLabs, type Setup } from '@/lib/resources/campus-setup'
import { formatDate, formatDateTime } from '@/lib/format'
import { accessContext } from '../access/context'
import { CampusProfile } from '@/components/institution/campus-management'
import { NativeSelect } from '@/components/ui/native-select'
import { Input } from '@/components/ui/input'
import { Button, buttonVariants } from '@/components/ui/button'
import { saveSetup } from './actions'
import { InviteLink } from './invite-link'

export const metadata = { title: 'University setup' }

export default async function Onboarding({ searchParams }: {
  searchParams: Promise<{ resource?: string; result?: string }>
}) {
  const context = await accessContext()
  if (!context) return <section className="surface-panel mx-auto max-w-xl space-y-4 p-6 sm:p-8">
    <ShieldCheck className="size-8 text-link" aria-hidden />
    <h1 className="text-2xl font-semibold">University setup</h1>
    <p className="text-sm leading-6 text-ink-muted">Set up two-step verification to manage your university, publish lab details and invite students or staff.</p>
    <Link className={buttonVariants({className:'whitespace-normal'})} href="/institution/access">Set up two-step verification</Link>
  </section>
  const id = context.institution.id
  const [params, directory, resources, details, setup] = await Promise.all([
    searchParams, getDirectory(), getCampusResources(id), publicLabs(id),
    campusSetup<Setup>('admin', { institution_id: id }),
  ])
  const campus = directory.institutions.find(i => i.id === id)
  if (!campus?.domain || !details || !setup) return <section className="space-y-4">
    <h1 className="text-2xl font-semibold">University setup</h1>
    <p role="alert">{campus && !campus.domain ? 'Contact ResourceHub to verify your university domain before publishing labs or issuing invitations.' : 'Could not load university settings. Check your staff session and retry.'}</p>
    <Link className="text-link underline" href="/institution/access?view=profile">Review university profile</Link>
  </section>
  const pin = details.profiles[0]
  const selected = resources.find(r => r.id === params.resource) ?? resources[0]
  const lab = details.labs.find(l => l.resource_id === selected?.id)
  const scope = <input type="hidden" name="institution_id" value={id} />
  const steps = [
    ['Profile', !!campus.description && !!campus.departments.length, '#profile'],
    ['Identity', !!pin?.mark, '#brand'],
    ['Laboratories', !!details.labs.length, '#lab'],
    ['Enrollment', !!setup.roster_count, '#enrollment'],
    ['Invitations', !!setup.invites.length, '#invite'],
  ] as const
  const completed = steps.filter(([, done]) => done).length
  return <div className="mx-auto max-w-4xl space-y-6 wrap-anywhere [&_form_label]:min-w-0 [&_form_label]:font-medium">
    <header className="space-y-2">
      <p className="eyebrow">{campus.name} · {campus.domain}</p>
      <h1 className="text-3xl font-semibold tracking-tight">University setup</h1>
      <Link href={'/universities/' + campus.slug} className="inline-flex min-h-11 items-center text-link underline">View public profile</Link>
      <div className="rounded-xl bg-[#242424] p-4 text-white sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-2 text-sm font-medium">
          <span>Setup progress</span><span className="text-emphasis tabular-nums">{completed} of {steps.length} configured</span>
        </div>
        <progress className="mb-3 block h-1.5 w-full accent-action" aria-label="Setup progress" value={completed} max={steps.length}/>
        <nav aria-label="University setup" className="flex flex-wrap gap-x-5">
        {steps.map(([title, done, href]) => <a key={href} href={href}
          className="flex min-h-11 items-center gap-2 text-sm font-medium hover:text-emphasis">
          {done ? <CircleCheck aria-hidden className="size-4 text-emphasis"/> : <CircleDashed aria-hidden className="size-4 text-white/70"/>}
          {title}<span className="sr-only">{done ? ' configured' : ' incomplete'}</span>
        </a>)}
        </nav>
      </div>
    </header>
    {params.result === 'error' && <p role="alert">Check the required fields and your campus permissions. Coordinates must be entered together.</p>}
    {params.result === 'saved' && <p role="status" className="rounded-lg bg-status-approved-bg p-3 text-status-approved">Changes saved.</p>}
    <div className="scroll-mt-28" id="profile"><CampusProfile campus={campus} /></div>
    <section className="surface-panel scroll-mt-28 space-y-3 p-5" id="brand">
      <h2 className="text-xl font-semibold">Public identity and location</h2>
      <p className="text-sm">Use the main campus entrance for the public map. Leave both coordinates blank to hide the pin.</p>
      <form action={saveSetup} className="grid gap-4 text-sm sm:grid-cols-2">
        {scope}
        <label>Initials<Input name="mark" maxLength={8} pattern="[A-Za-z0-9]{2,8}" defaultValue={pin?.mark ?? ''} placeholder="2–8 letters or digits" /></label>
        <label>Accent<NativeSelect name="accent" defaultValue={pin?.accent ?? 'orange'}>
          {['orange','teal','blue','rose'].map(color => <option key={color}>{color}</option>)}
        </NativeSelect></label>
        <label>Latitude<Input name="latitude" type="number" step="any" min="-90" max="90" defaultValue={pin?.latitude ?? ''} /></label>
        <label>Longitude<Input name="longitude" type="number" step="any" min="-180" max="180" defaultValue={pin?.longitude ?? ''} /></label>
        <Button type="submit" name="action" value="brand">Publish identity</Button>
      </form>
    </section>
    <section className="surface-panel scroll-mt-28 space-y-4 p-5" id="lab">
      <h2 className="text-xl font-semibold">Laboratories</h2>
      {!selected || !campus.departments.length ? <p>Add departments in Profile and publish an instrument to assign a lab.</p> : <>
        <form action="/institution/onboarding#lab" className="flex flex-wrap items-end gap-2 text-sm">
          <label className="min-w-0 flex-1">Equipment<NativeSelect name="resource" defaultValue={selected.id}>
            {resources.map(r => <option key={r.id} value={r.id}>{r.name} · {r.location}</option>)}
          </NativeSelect></label>
          <Button variant="outline" type="submit">Load equipment</Button>
        </form>
        <form action={saveSetup} key={selected.id} className="grid gap-3 text-sm sm:grid-cols-2">
          {scope}
          <input type="hidden" name="resource_id" value={selected.id} />
          <h3 className="col-span-full font-medium">{selected.name} · {selected.location}</h3>
          <label>Department<NativeSelect name="department" required defaultValue={lab?.department}>
            {campus.departments.map(d => <option key={d}>{d}</option>)}
          </NativeSelect></label>
          <label>Lab name<Input name="lab" required maxLength={120} defaultValue={lab?.lab} /></label>
          <label>Methods<Input name="methods" maxLength={240} defaultValue={lab?.methods} /></label>
          <label>Sample types<Input name="samples" maxLength={240} defaultValue={lab?.samples} /></label>
          <label className="col-span-full">Precision and units<Input name="precision_note" maxLength={120} defaultValue={lab?.precision_note} /></label>
          <Button type="submit" name="action" value="lab">Publish lab details</Button>
          {lab && <Button type="submit" name="action" value="unassign" variant="outline" formNoValidate>Remove lab assignment</Button>}
        </form>
      </>}
    </section>
    <section id="enrollment" className="surface-panel scroll-mt-28 space-y-3 p-5">
      <h2 className="text-xl font-semibold">Enrollment · {setup.roster_count} students</h2>
      <Link className="inline-flex min-h-11 items-center text-link underline" href="/institution/access?view=roster">Import or update students</Link>
      <div className="rounded-xl bg-canvas px-4 py-2 text-sm">
        <Link className="inline-flex min-h-11 items-center font-semibold text-link underline" href="/institution/semester">Manage semester access</Link>
        <p className="pb-2 text-ink-muted">Check university sign-in, set department rules and review enrollments for renewal or graduation.</p>
      </div>
      <h3 className="font-semibold">Expired or due within 30 days</h3>
      {!setup.renewals.length ? <p>No renewals due.</p> : <ul className="divide-y divide-line text-sm">
        {setup.renewals.map(row => <li className="py-3" key={row.email}>{row.email}
          {row.academic_year && ' · Year ' + row.academic_year} · {formatDate(row.valid_until)}</li>)}
      </ul>}
      {setup.renewals.length === 50 && <p>Showing the first 50. Open the roster to review all students.</p>}
    </section>
    <section id="invite" className="surface-panel scroll-mt-28 space-y-4 p-5">
      <h2 className="text-xl font-semibold">Invite students and staff</h2>
      <p className="text-sm">Share a private link valid for 72 hours. Only the verified recipient can use it. Campus approval is still required. Reissuing an invitation replaces the previous link.</p>
      <form action={saveSetup} className="flex flex-wrap items-end gap-3 text-sm">
        {scope}
        <label className="min-w-0 grow">Recipient email<Input type="email" required name="email" maxLength={254} /></label>
        <label>Application<NativeSelect name="kind"><option value="student">Student</option><option value="resource_owner">Resource manager</option></NativeSelect></label>
        <Button type="submit" name="action" value="invite">Create invitation</Button>
      </form>
      <ul className="divide-y divide-line text-sm">
        {setup.invites.map(invite => <li key={invite.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
          <div className="min-w-0 grow">{invite.email} · {invite.kind === 'student' ? 'Student' : 'Manager'}
            <p className="text-ink-muted">Expires {formatDateTime(invite.expires_at)}</p>
          </div>
          <InviteLink id={invite.id} />
          <form action={saveSetup}>{scope}<input type="hidden" name="id" value={invite.id} />
            <Button type="submit" name="action" value="revoke" variant="destructive">Revoke</Button>
          </form>
        </li>)}
      </ul>
      {setup.invites.length === 100 && <p>Showing the newest 100 links.</p>}
    </section>
  </div>
}
