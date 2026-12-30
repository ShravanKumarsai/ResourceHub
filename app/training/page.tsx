import { randomUUID } from 'node:crypto'
import { notFound } from 'next/navigation'
import { RouteLink as Link } from '@/components/ui/route-link'
import { SectionCard, PageHeader } from '@/components/page-header'
import { WorkflowForm } from '@/components/app/workflow-form'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { NativeSelect } from '@/components/ui/native-select'
import { isUuid } from '@/lib/auth/access'
import { formatDateTime } from '@/lib/format'
import { loadDesk, saveDesk } from '../equipment/desk'

export const metadata = { title: 'Training passport' }

type Listing = { id: string; name: string; campus: string; status: string; expires?: string }
type Passport = {
  name: string; training: string[]; safety: string[]; manager: boolean; required: boolean; passed: boolean
  course: { version: number; instructions: string; video?: string; question: string } | null
  clearance: { decision: string; until: string | null } | null
  partners: { id: string; source: string; expires: string }[] | null
  bookings: { id: string; time: string }[] | null
  reviews: { id: string; name: string; decision: string; until?: string; partner?: string; expires?: string }[] | null
}

export default async function Training({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id } = await searchParams
  if (id && !isUuid(id)) notFound()
  const unit = id ? await loadDesk<Passport>('safety_desk', id) : null
  const units = id ? null : await loadDesk<Listing[]>('safety_desk')
  return <main id="main" className="container-page min-h-screen space-y-6 py-8 wrap-anywhere">
    <nav className="flex flex-wrap gap-x-5 text-sm font-semibold text-link [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center">
      <Link href="/auth/status">Workspaces</Link><Link href="/training">Training passport</Link>
      {unit && <Link href={(unit.manager ? '/owner/resources/' : '/student/explore/')+id}>Equipment details</Link>}
    </nav>
    <PageHeader title={unit?.name ?? 'Training passport'} description="Check safety requirements and clearance before collecting equipment."/>
    {unit && id ? <Details id={id} unit={unit}/> : units ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {units.map(r => <Link key={r.id} className="surface-panel block space-y-1 p-5 hover:border-orange-500" href={'/training?id='+r.id}>
        <span className="text-sm text-ink-muted">{r.campus}</span>
        <strong className="block text-lg">{r.name}</strong>
        <span className="text-sm capitalize">{r.status}{r.expires && ' · '+formatDateTime(r.expires)}</span>
      </Link>)}
      {!units.length && <p>No equipment available for this membership.</p>}
    </div> : <p role="alert">Check your membership and choose an available unit.</p>}
  </main>
}

function Details({ id, unit }: { id: string; unit: Passport }) {
  const save = (action: string) => saveDesk.bind(null, 'safety_desk', id, action)
  const { course, clearance } = unit
  const version = <input type="hidden" name="version" value={course?.version ?? 0}/>
  const current = clearance?.until && new Date(clearance.until).getTime() > Date.now()
  return <div className="grid items-start gap-5 lg:grid-cols-2">
    <SectionCard title="Safe operation" bodyClassName="space-y-4 text-sm leading-6">
      <ul className="list-disc space-y-1 pl-5">
        {[...unit.training, ...unit.safety].map((rule, i) => <li key={i}>{rule}</li>)}
      </ul>
      {course ? <>
        <h3 className="font-semibold">Standard procedure · Version {course.version}</h3>
        <p className="whitespace-pre-wrap">{course.instructions}</p>
        {course.video && <a className="inline-flex min-h-11 items-center text-link underline" href={course.video} target="_blank" rel="noopener noreferrer">Watch demonstration (opens a new tab)</a>}
      </> : <p>{unit.required ? 'Request a practical review on the equipment page.' : 'Follow campus instructions before use.'}</p>}
      {clearance && <p className="font-medium">{clearance.decision === 'verified' && !current ? 'Expired' : clearance.decision}
        {clearance.until && ' · '+formatDateTime(clearance.until)}</p>}
      {!unit.manager && course && !current && (unit.passed && clearance?.decision === 'pending'
        ? <p>Procedure check passed. Your manager will review practical training.</p>
        : <WorkflowForm action={save('assess')} label="Check answer and request review">
          {version}
          <label>{course.question}<NativeSelect name="answer" required defaultValue="">
            <option value="">Choose one</option><option value="true">True</option><option value="false">False</option>
          </NativeSelect></label>
          {!!unit.partners?.length && <label>Share a qualification with this manager (optional)
            <NativeSelect name="partner" defaultValue=""><option value="">Local practical review</option>
              {unit.partners.map(p => <option value={p.id} key={p.id}>{p.source} · {formatDateTime(p.expires)}</option>)}
            </NativeSelect>
          </label>}
          <label><input type="checkbox" name="confirm" value="yes" required/>I have read the current procedure and safety rules.</label>
        </WorkflowForm>)}
    </SectionCard>
    {unit.manager && <>
      <SectionCard title="Publish a safety procedure" description="A new version requires a fresh assessment for all current students. Add safety and training instructions to the listing first.">
        <WorkflowForm action={save('publish')} label="Publish new version">
          {version}
          <label>Standard procedure<Textarea name="note" minLength={12} maxLength={2000} defaultValue={course?.instructions} required/></label>
          <label>HTTPS demonstration link (optional)<Input name="video" type="url" pattern="https://.*" maxLength={500} defaultValue={course?.video ?? ''}/></label>
          <label>True or false statement<Input name="question" minLength={8} maxLength={300} required defaultValue={course?.question}/></label>
          <label>Correct answer<NativeSelect name="correct" required defaultValue="">
            <option value="">Choose one</option><option value="true">True</option><option value="false">False</option>
          </NativeSelect></label>
          <label><input type="checkbox" name="confirm" value="yes" required/>Require verified training permanently and reset existing clearances.</label>
        </WorkflowForm>
      </SectionCard>
      {course && <SectionCard title="Practical reviews" bodyClassName="space-y-5 text-sm">
        {unit.reviews?.map(r => <article className="space-y-2 border-b border-line pb-4" key={r.id}>
          <strong>{r.name || 'Student'} · {r.decision}</strong>
          <p>Membership {r.id}</p>
          {r.until && <p>Expiry {formatDateTime(r.until)}</p>}
          {r.partner && r.expires && <p>Partner qualification from {r.partner} · {formatDateTime(r.expires)}</p>}
          <WorkflowForm action={save(r.partner ? 'recognise' : 'verify')} label={r.partner ? 'Recognise qualification' : 'Verify practical training'}>
            {version}<input type="hidden" name="member" value={r.id}/>
            <label>Valid until (IST, within two years)<Input name="until" type="datetime-local" required/></label>
            <label><input type="checkbox" name="confirm" value="yes" required/>I verified identity and practical competence.</label>
          </WorkflowForm>
          <WorkflowForm action={save('decline')} label={r.decision === 'verified' ? 'Revoke clearance' : 'Decline review'} danger>
            {version}<input type="hidden" name="member" value={r.id}/>
          </WorkflowForm>
        </article>) ?? <p>No completed assessments yet.</p>}
      </SectionCard>}
    </>}
    <SectionCard title="Urgent safety report" description="Stop use and contact campus emergency staff directly for immediate danger.">
      {unit.manager || unit.bookings?.length ? <WorkflowForm action={save('hazard')} label="Report critical incident" danger>
        <input type="hidden" name="key" value={randomUUID()}/>
        {!unit.manager && <label>Your session<NativeSelect name="booking" required defaultValue="">
          <option value="">Choose session</option>
          {unit.bookings?.map(b => <option key={b.id} value={b.id}>{formatDateTime(b.time)}</option>)}
        </NativeSelect></label>}
        <label>Describe the hazard<Textarea name="note" minLength={10} maxLength={1000} required/></label>
      </WorkflowForm> : <p className="text-sm">Reports need a confirmed session. Alert the lab manager directly if you have no booking.</p>}
    </SectionCard>
  </div>
}
