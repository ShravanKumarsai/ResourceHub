'use client'

import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ProgressButton } from '@/components/app/action-progress'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { RouteLink as Link } from '@/components/ui/route-link'
import { Textarea } from '@/components/ui/textarea'
import type { AccessIntent } from '@/lib/auth/intent'
import type { CampusResource, Directory } from '@/lib/resources/campus'
import { createClient } from '@/lib/supabase/client'
import { institutionDateTime } from '@/components/institution/ist'
import { applicationData, validEvidence, type Initial, type Mine } from './model'

type FormProps = {
  draft: AccessIntent
  directory: Directory
  homes: Mine['homes']
  initial?: Initial
  correction?: string
  userId: string
  email: string
  today: string
}

function Field({ title, children }: { title: string; children: ReactNode }) {
  return <label className="block min-w-0 space-y-1.5">
    <span className="block text-sm font-medium">{title}</span>
    {children}
  </label>
}

const evidence = 'access-evidence'
const grid = 'grid gap-4 sm:grid-cols-2'
const hint = 'text-sm leading-5 text-ink-muted wrap-anywhere'

function InstitutionFields({ email, details }: { email: string; details: Initial['details'] }) {
  return <>
    <p className={hint}>ResourceHub verifies your official domain and authorization to represent this institution before appointing its first administrator.</p>
    <Field title="Official university name"><Input name="name" defaultValue={details.name} required minLength={2} maxLength={200} /></Field>
    <Field title="Official website"><Input name="website" defaultValue={details.website} required type="url" placeholder="https://university.ac.in" pattern="https://.+" maxLength={400} /></Field>
    <Field title="Institutional email domain"><Input name="domain" required defaultValue={details.domain ?? email.split('@')[1]} maxLength={253} /></Field>
    <p className={hint}>This must match your account email. Use your university’s official mailbox.</p>
    <Field title="City (optional)"><Input name="city" defaultValue={details.city} maxLength={120} /></Field>
    <Field title="University profile (optional)"><Textarea name="description" defaultValue={details.description} maxLength={2000} /></Field>
  </>
}

function ProjectFields({ researcher, details }: { researcher: boolean; details: Initial['details'] }) {
  return <>
    {researcher && details.project_id && <input type="hidden" name="project_id" value={details.project_id} />}
    <Field title="Research project"><Input name="project" defaultValue={details.project} required minLength={3} maxLength={160} /></Field>
    <Field title="Research proposal"><Textarea name="proposal" defaultValue={details.proposal} required minLength={20} maxLength={4000} rows={5} placeholder="Describe your research, methods and equipment needs in at least 20 characters." /></Field>
    {researcher && <>
      <Field title="Current affiliation (optional)"><Input name="affiliation" defaultValue={details.affiliation} maxLength={200} /></Field>
      <Field title="ORCID iD (optional)"><Input name="orcid" defaultValue={details.orcid} placeholder="0000-0000-0000-0000" pattern="[0-9]{4}-[0-9]{4}-[0-9]{4}-[0-9]{3}[0-9X]" maxLength={19} /></Field>
      <Field title="Relevant experience (optional)"><Textarea name="experience" defaultValue={details.experience} maxLength={1500} /></Field>
    </>}
    <Field title="Funding source (optional)"><Input name="funding" defaultValue={details.funding} maxLength={200} /></Field>
  </>
}

export function ApplicationForm({ draft, homes, directory, initial, correction, userId, email, today }: FormProps) {
  const router = useRouter()
  const { kind } = draft
  const external = kind === 'visit' || kind === 'researcher'
  const details = initial?.details ?? {}
  const [home, setHome] = useState(initial?.home_id ?? (homes.length === 1 ? homes[0].id : ''))
  const [campusId, setCampusId] = useState(draft.institution ?? '')
  const [start, setStart] = useState(external && initial?.valid_from && initial.valid_from >= today ? initial.valid_from : today)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const host = directory.institutions.find(item => item.id === campusId)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ key: string; rows: Pick<CampusResource, 'id' | 'name'>[]; failed: boolean }>()
  const eligible = !!(external && host && (kind !== 'visit' || home))
  const chosen = !search && draft.institution === campusId ? draft.resource : undefined
  const key = JSON.stringify([campusId, home, kind, search, page, attempt, chosen])
  const loading = eligible && result?.key !== key
  const equipment = eligible && result?.key === key ? result.rows.slice(0, 25) : []
  useEffect(() => {
    if (!eligible) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      const { data, error } = await createClient().rpc('case_workflow', {
        p_action: 'equipment',
        p_data: { institution_id: campusId, home_id: home || null, kind, resource_id: chosen, q: search, page },
      }).abortSignal(controller.signal)
      if (!controller.signal.aborted) setResult({
        key, rows: Array.isArray(data) ? data as { id: string; name: string }[] : [], failed: !!error,
      })
    }, search ? 250 : 0)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [eligible, key, campusId, home, kind, chosen, page, search])

  function resetSearch() { setPage(1); setSearch('') }

  const maxDate = new Date(today)
  maxDate.setUTCFullYear(maxDate.getUTCFullYear() + (external ? 2 : 8))
  const max = maxDate.toISOString().slice(0, 10)

  async function save(form: HTMLFormElement) {
    if (pending) return
    const data = applicationData(kind, new FormData(form))
    setPending(true)
    setError('')
    try {
      const { error } = await createClient().rpc('case_workflow', { p_action: 'save', p_data: data })
      if (error) throw error
      toast.success('Private draft saved. Attach your PDF when you submit.')
      router.refresh()
    } catch {
      setError('Could not save your draft. Keep this page open and retry.')
    } finally {
      setPending(false)
    }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || sent) return
    const form = new FormData(event.currentTarget)
    const data = applicationData(kind, form)
    setError('')
    setPending(true)
    try {
      const client = createClient()
      const file = form.get('evidence')
      if (file instanceof File && file.size) {
        if (!await validEvidence(file)) {
          setError('Choose a PDF of 5 MB or less.')
          return
        }
        const path = userId + '/' + crypto.randomUUID() + '.pdf'
        const upload = await client.storage.from(evidence).upload(path, file, { upsert: false })
        if (upload.error) {
          setError('Your private document did not upload. Check the file and try again.')
          return
        }
        data.document_path = path
      }
      const result = await client.rpc('case_workflow', {
        p_action: correction ? 'resubmit' : 'apply', p_data: correction ? { ...data, id: correction } : data,
      })
      if (result.error) {
        // Storage policies permit only the applicant's unlinked upload to be removed.
        if (typeof data.document_path === 'string') await client.storage.from(evidence).remove([data.document_path])
        setError(result.error.code === '23505' ? 'An application is already awaiting review. Check your history.' :
          result.error.code === 'P0001' ? result.error.message : 'Check your details and eligibility, then try again.')
        return
      }
      setSent(true)
      if (correction) router.replace('/access?case=' + correction)
      router.refresh()
    } catch {
      setError('Connection interrupted. Check your application history before retrying.')
    } finally {
      setPending(false)
    }
  }

  if (sent) return <div role="status" className="space-y-3">
    <p className="font-semibold text-status-approved">Application submitted</p>
    <p className={hint}>{kind === 'visit' ? 'Your home college must endorse the request before the host reviews it.' :
      kind === 'institution' ? 'ResourceHub will review your university registration.' : 'Your university will review your request.'} Follow the decision in your application history.</p>
    <Link href="/access" className="text-sm font-medium text-link underline">Back to all applications</Link>
  </div>

  if (kind === 'visit' && !homes.length) return <div className="space-y-3">
    <p className={hint}>Your home college must verify your enrollment before it can endorse a visit.</p>
    <Link href="/access?kind=student" className="font-medium text-link underline">Apply for student enrollment</Link>
  </div>

  return <form onSubmit={send} className="space-y-4">
    <fieldset className="min-w-0 space-y-4 [&_input]:min-h-11 [&_select]:h-11 [&_select]:text-base md:[&_select]:text-sm" disabled={pending}>
      {kind === 'institution' ? <InstitutionFields email={email} details={details} /> : <>
        {kind === 'visit' && <>
          <p className={hint}>Your home college endorses the request first. The host university then decides whether to grant access.</p>
          <Field title="Home institution">
            <NativeSelect name="home_id" value={home} required onChange={e => {
              resetSearch()
              setHome(e.target.value)
              if (e.target.value === campusId) setCampusId('')
            }}>
              <option value="">Choose your college</option>
              {homes.filter(item => !correction || item.id === home).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </NativeSelect>
          </Field>
        </>}
        <Field title={external ? 'Host university' : 'Home institution'}>
          <NativeSelect name="institution_id" value={host && (kind !== 'visit' || home !== campusId) ? campusId : ''}
            required onChange={e => { resetSearch(); setCampusId(e.target.value) }}>
            <option value="">Choose an institution</option>
            {directory.institutions.filter(item => (!correction || item.id === campusId) && (kind !== 'visit' || item.id !== home))
              .map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </NativeSelect>
        </Field>
        {host?.review_days && <p className={hint}>Expected review within {host.review_days} days.</p>}
        {external ? <>
          {eligible && !correction && <Field title="Find equipment by name">
            <Input type="search" value={search} maxLength={100} onChange={e => { setPage(1); setSearch(e.target.value) }} />
          </Field>}
          <Field title="Equipment">
            <NativeSelect key={key + loading} name="resource_id" required disabled={!equipment.length}
              defaultValue={equipment.some(item => item.id === chosen) ? chosen : ''}>
              <option value="">{loading ? 'Checking eligibility…' : 'Choose equipment'}</option>
              {equipment.filter(item => !correction || item.id === chosen).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </NativeSelect>
          </Field>
          {eligible && !loading && result?.failed ? <div role="alert">
            Could not load equipment. <Button type="button" variant="outline" onClick={() => setAttempt(attempt + 1)}>Retry</Button>
          </div> : eligible && !loading && !equipment.length && <p className={hint} role="status">
            {search ? 'No matching equipment.' : 'No listed equipment here accepts this type of application.'}
            {' '}<Link href="/universities" className="font-medium text-link underline">Browse other universities</Link>
          </p>}
          {eligible && !correction && (page > 1 || (result?.rows.length ?? 0) > 25) && <div className="flex items-center gap-2 text-sm">
            <Button type="button" variant="outline" disabled={page === 1 || loading} onClick={() => setPage(page - 1)}>Previous</Button>
            Page {page}
            <Button type="button" variant="outline" disabled={loading || (result?.rows.length ?? 0) <= 25} onClick={() => setPage(page + 1)}>Next</Button>
          </div>}
          <ProjectFields researcher={kind === 'researcher'} details={details} />
        </> : <>
          {host?.domain && <p className={hint}>Use your @{host.domain} address or ask your university to add your account email and enrollment details to its roster.</p>}
          <div className={grid}>
            <Field title="Student ID"><Input name="student_id" defaultValue={details.student_id} required maxLength={80} /></Field>
            <Field title="Academic year"><Input name="year" defaultValue={details.year} required maxLength={32} placeholder="e.g. Year 2" /></Field>
          </div>
          <Field title="Department">
            {host?.departments.length ? <NativeSelect key={host.id} name="department" defaultValue={details.department ?? ''} required>
              <option value="">Choose a department</option>
              {host.departments.map(item => <option key={item} value={item}>{item}</option>)}
            </NativeSelect> : <Input name="department" defaultValue={details.department} required maxLength={120} />}
          </Field>
        </>}
        <div className={external ? grid : undefined}>
          {external && <Field title="First day of access">
            <Input type="date" name="valid_from" value={start} onChange={e => setStart(e.target.value)} min={today} max={max} required />
          </Field>}
          <Field title={external ? 'Last day of access' : 'Enrollment end date'}>
            <Input type="date" name="valid_until" defaultValue={initial?.valid_until ?? ''} min={start || today} max={max} required />
          </Field>
        </div>
        <p className={hint}>Dates include the final day in Indian Standard Time.</p>
      </>}
      <Field title="Supporting document (optional)">
        <Input type="file" name="evidence" accept="application/pdf,.pdf" className="py-2 text-sm" />
      </Field>
      <p className={hint}>One private PDF, up to 5 MB. Share only the proof reviewers need. Omit unrelated personal information.</p>
    </fieldset>
    {error && <p role="alert" className="rounded-lg bg-status-rejected-bg p-3 text-sm text-status-rejected">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <ProgressButton type="submit" pending={pending} pendingLabel="Saving…" disabled={external && !equipment.length}>
        {correction ? 'Resubmit application' : 'Submit application'}
      </ProgressButton>
      {!correction && <Button type="button" variant="outline" disabled={pending}
        onClick={e => { if (e.currentTarget.form) void save(e.currentTarget.form) }}>Save private draft</Button>}
    </div>
    <p className={hint}>{correction ? 'Your original document stays attached unless you upload a replacement.' :
      'Saving replaces your previous draft of this type. Only you can see it. Attach your PDF when submitting.'}</p>
  </form>
}

export function DiscardDraft({ kind }: { kind: AccessIntent['kind'] }) {
  const router = useRouter()
  const [confirm, setConfirm] = useState(false)
  const [pending, setPending] = useState(false)
  return !confirm ? <Button variant="ghost" size="sm" onClick={() => setConfirm(true)}>Discard</Button> : <div>
    <Button variant="destructive" size="sm" disabled={pending} onClick={async () => {
      setPending(true)
      try {
        const { error } = await createClient().rpc('case_workflow', { p_action: 'discard', p_data: { kind } })
        if (error) throw error
        router.refresh()
      } catch { toast.error('Draft could not be removed.') } finally { setPending(false) }
    }}>Delete draft</Button>
    <Button variant="ghost" size="sm" disabled={pending} onClick={() => setConfirm(false)}>Keep draft</Button>
  </div>
}

export function ReviewActions({ id, document, waiting, correction, appealBy }: {
  id: string; document: string | null; waiting: boolean; correction: boolean; appealBy?: string | null
}) {
  const router = useRouter()
  const [confirm, setConfirm] = useState(false)
  const [pending, setPending] = useState(false)

  async function perform(action: 'withdraw' | 'download') {
    if (pending) return
    const client = createClient()
    setPending(true)
    try {
      if (action === 'download' && document) {
        const { data, error } = await client.storage.from(evidence).createSignedUrl(document, 60, { download: 'supporting-document.pdf' })
        if (error) throw error
        window.location.assign(data.signedUrl)
      } else if (action === 'withdraw') {
        const { error } = await client.rpc(correction ? 'case_workflow' : 'campus_access', { p_action: 'withdraw', p_data: { id } })
        if (error) throw error
        toast.success('Application withdrawn.')
        router.refresh()
        setConfirm(false)
      }
    } catch {
      toast.error(action === 'withdraw' ? 'Could not withdraw this request. Refresh to see its latest status.' : 'Your document could not be downloaded.')
    } finally {
      setPending(false)
    }
  }
  return <div className="flex flex-wrap items-center gap-2">
    {appealBy && <details className="w-full">
      <summary className="cursor-pointer py-2 font-medium text-link">Appeal by {institutionDateTime(appealBy)}</summary>
      <form className="space-y-2" onSubmit={async event => {
        event.preventDefault()
        const note = String(new FormData(event.currentTarget).get('note')).trim()
        if (note.length < 10) return toast.error('Explain the appeal in at least 10 characters.')
        setPending(true)
        try {
          const { error } = await createClient().rpc('case_workflow', { p_action: 'appeal', p_data: { id, note } })
          if (error) throw error
          toast.success('Appeal sent for independent review.')
          router.refresh()
        } catch { toast.error('Could not submit this appeal. Check the deadline and current status.') } finally { setPending(false) }
      }}>
        <label className="block">Why should a different reviewer reconsider this decision?
          <Textarea name="note" required minLength={10} maxLength={1000} className="mt-1" />
        </label>
        <p className={hint}>One appeal per application. The original decision stays in your history.</p>
        <ProgressButton type="submit" pending={pending} pendingLabel="Sending…">Submit appeal</ProgressButton>
      </form>
    </details>}
    {document && !confirm && <Button variant="outline" size="sm" disabled={pending} onClick={() => perform('download')}>Download PDF</Button>}
    {waiting && (confirm ? <>
      <ProgressButton pending={pending} pendingLabel="Withdrawing…" size="sm" variant="destructive" onClick={() => perform('withdraw')}>Confirm withdrawal</ProgressButton>
      <Button variant="ghost" size="sm" disabled={pending} onClick={() => setConfirm(false)}>Keep request</Button>
    </> : <Button variant="ghost" size="sm" disabled={pending} onClick={() => setConfirm(true)}>Withdraw</Button>)}
  </div>
}
