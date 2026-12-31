import type { AdminData } from '@/app/institution/access/model'
import type { Campus } from '@/lib/resources/campus'
import { formatDate, indiaDate } from '@/lib/format'
import { RouteLink as Link } from '@/components/ui/route-link'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { NativeSelect } from '@/components/ui/native-select'
import { AccessForm, RosterUpload, ShareEnrollment, InviteStudent } from './access-form'

export function RosterManagement({ campus, rows }: { campus: Campus; rows: AdminData['roster'] }) {
  return <>
    <section>
      <h2 className="text-xl font-semibold">Enrollment roster</h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-ink-muted">
        Use the email students will verify when they register. Share the application link through your college.
        Saving entries updates matching emails. Each application still needs review.
      </p>
      <ShareEnrollment campus={campus.id} />
    </section>
    <div className="grid gap-4 xl:grid-cols-2">
      <section className="surface-panel min-w-0 space-y-4 p-4 sm:p-5">
        <h3 className="font-semibold">Add or update a student</h3>
        <AccessForm campus={campus.id} action="roster" label="Save student">
          <div className="grid gap-3 sm:grid-cols-2">
            <label>Email<Input name="email" type="email" maxLength={254} required className="mt-1 h-11" /></label>
            <label>Student ID<Input name="student_id" maxLength={80} required className="mt-1 h-11" /></label>
            <label>Department<Input name="department" list="departments" maxLength={120} required className="mt-1 h-11" /></label>
            <datalist id="departments">{campus.departments.map(d => <option key={d}>{d}</option>)}</datalist>
            <label>Study year (optional)<Input name="academic_year" min="1" max="12" type="number" className="mt-1 h-11" /></label>
            <label className="min-w-0">Enrolled through<Input name="valid_until" type="date" required min={indiaDate()} className="mt-1 h-11" /></label>
          </div>
        </AccessForm>
      </section>
      <section className="surface-panel min-w-0 space-y-4 p-4 sm:p-5">
        <h3 className="font-semibold">Upload a class list</h3>
        <RosterUpload campus={campus.id} />
      </section>
    </div>
    <section className="surface-panel p-4">
      <h3 className="font-semibold">Saved students</h3>
      {rows.length ? <ul className="mt-3 divide-y divide-line text-sm">
        {rows.map(row => <li key={row.email} className="grid gap-1 py-3 md:grid-cols-4">
          <span className="font-medium">{row.email}</span><span>{row.student_id} · {row.department}{row.academic_year && ' · Year ' + row.academic_year}</span>
          <span>{row.valid_until < indiaDate() ? 'Expired ' : 'Through '}{formatDate(row.valid_until)}</span>
          {row.valid_until >= indiaDate() && (campus.domain ? <Link className="inline-flex min-h-11 items-center text-link underline" href="/institution/onboarding#invite">Create private invitation</Link> : <InviteStudent campus={campus.id} email={row.email} />)}
          <details className="col-span-full">
            <summary className="cursor-pointer py-2 font-medium">Remove roster entry</summary>
            <AccessForm campus={campus.id} action="remove" danger label="Remove entry">
              <input type="hidden" name="email" value={row.email} />
              <input type="hidden" name="student_id" value={row.student_id} />
              <label className="flex min-h-11 items-center gap-2">
                <input type="checkbox" name="confirmed" required className="size-5 shrink-0 accent-teal" />
                I understand that current grants and reservations stay active. Review them under Granted access.
              </label>
            </AccessForm>
          </details>
        </li>)}
      </ul> : <p className="mt-2 text-sm text-ink-muted">Your roster is empty.</p>}
    </section>
  </>
}

export function CampusProfile({ campus }: { campus: Campus }) {
  return <section className="surface-panel max-w-3xl space-y-4 p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xl font-semibold">Public university profile</h2>
      <Link href={'/universities/' + campus.id} className="inline-flex min-h-11 items-center text-sm font-semibold text-link underline">
        View listing
      </Link>
    </div>
    <p className="text-sm text-ink-muted">
      {campus.domain ? 'Verified email domain · ' + campus.domain : 'No verified email domain.'} Contact ResourceHub to verify or change your domain.
      {' '}<Link href="/institution/settings" className="text-link underline">Edit support details</Link>
    </p>
    <AccessForm campus={campus.id} action="profile" label="Publish changes">
      <div className="grid gap-3 sm:grid-cols-2">
        <label>City<Input name="city" defaultValue={campus.city ?? ''} maxLength={120} className="mt-1 h-11" /></label>
        <label>Website<Input name="website" defaultValue={campus.website ?? ''} maxLength={400} type="url" placeholder="https://" className="mt-1 h-11" /></label>
      </div>
      <label className="block">About the institution
        <Textarea name="description" className="mt-1 min-h-32" maxLength={2000} defaultValue={campus.description ?? ''} />
      </label>
      <label className="block">Departments (one per line)
        <Textarea name="departments" className="mt-1 min-h-28" defaultValue={campus.departments.join('\n')} />
      </label>
      <p className="text-xs leading-5 text-ink-muted">Keep department names consistent across the roster, equipment policies and student applications.</p>
    </AccessForm>
  </section>
}

export function Partnerships({ campus, names, partnerships, unavailable }: {
  campus: string; names: Map<string, string>; partnerships: AdminData['partnerships']; unavailable: string[]
}) {
  const busy = new Set(unavailable)
  const choices = [...names].filter(([id]) => id !== campus && !busy.has(id))
  return <>
    <section className="surface-panel space-y-3 p-4 text-sm sm:p-5">
      <h2 className="text-lg font-semibold">Institution partnerships</h2>
      <p className="max-w-2xl leading-6 text-ink-muted">
        Both campuses must agree. Students can then request partner equipment and rates. Each visit still requires a home endorsement and host approval.
      </p>
      {choices.length ? <AccessForm action="partner" campus={campus} label="Request partnership">
        <label className="block max-w-md">University
          <NativeSelect name="to_id" className="mt-1 h-11" defaultValue="" required>
            <option value="" disabled>Select university</option>
            {choices.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </NativeSelect>
        </label>
      </AccessForm> : <p>No other universities are available for new requests.</p>}
    </section>
    {partnerships.map(p => {
      const incoming = p.to_id === campus
      const other = incoming ? p.from_id : p.to_id
      const active = p.status === 'active'
      return <section key={p.id} className="surface-panel space-y-3 p-4 sm:p-5">
        <h3 className="font-semibold">{names.get(other) ?? 'Inactive institution'}</h3>
        <p className="text-sm capitalize text-ink-muted">{incoming ? 'Incoming' : 'Outgoing'} · {p.status}</p>
        {(active || (incoming && p.status === 'pending')) && <AccessForm campus={campus} action="partnership" id={p.id}
          label={active ? 'End partnership' : 'Save decision'} danger={active}>
          {active ? <input type="hidden" name="decision" value="revoke" /> : <label className="block max-w-md">Decision
            <NativeSelect name="decision" required defaultValue="" className="mt-1 h-11">
              <option value="" disabled>Choose a decision</option>
              <option value="approve">Approve partnership</option>
              <option value="reject">Reject request</option>
            </NativeSelect>
          </label>}
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" name="confirmed" required className="size-5 shrink-0 accent-teal" />
            {active ? 'I understand this may affect upcoming visits and bookings.' : 'I verified this request with the other institution.'}
          </label>
        </AccessForm>}
      </section>
    })}
  </>
}
