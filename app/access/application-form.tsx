'use client'

import { useState, type FormEvent, type ReactNode } from 'react'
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
import { acceptsApplication, applicationData, validEvidence, type Mine } from './model'

type FormProps = {
  draft: AccessIntent
  directory: Directory
  homes: Mine['homes']
  resources: Pick<CampusResource, 'id' | 'institution_id' | 'name'>[]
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

function InstitutionFields({ email }: { email: string }) {
  return <>
    <p className={hint}>ResourceHub verifies your official domain and authorization to represent this institution before appointing its first administrator.</p>
    <Field title="Official university name"><Input name="name" required minLength={2} maxLength={200} /></Field>
    <Field title="Official website"><Input name="website" required type="url" placeholder="https://university.ac.in" pattern="https://.+" maxLength={400} /></Field>
    <Field title="Institutional email domain"><Input name="domain" required defaultValue={email.split('@')[1]} maxLength={253} /></Field>
    <p className={hint}>This must match your account email. Use your university’s official mailbox.</p>
    <Field title="City (optional)"><Input name="city" maxLength={120} /></Field>
    <Field title="University profile (optional)"><Textarea name="description" maxLength={2000} /></Field>
  </>
}

function ProjectFields({ researcher }: { researcher: boolean }) {
  return <>
    <Field title="Research project"><Input name="project" required minLength={3} maxLength={160} /></Field>
    <Field title="Research proposal"><Textarea name="proposal" required minLength={20} maxLength={4000} rows={5} placeholder="Describe your research, methods and equipment needs in at least 20 characters." /></Field>
    {researcher && <>
      <Field title="Current affiliation (optional)"><Input name="affiliation" maxLength={200} /></Field>
      <Field title="ORCID iD (optional)"><Input name="orcid" placeholder="0000-0000-0000-0000" pattern="[0-9]{4}-[0-9]{4}-[0-9]{4}-[0-9]{3}[0-9X]" maxLength={19} /></Field>
      <Field title="Relevant experience (optional)"><Textarea name="experience" maxLength={1500} /></Field>
    </>}
    <Field title="Funding source (optional)"><Input name="funding" maxLength={200} /></Field>
  </>
}

export function ApplicationForm({ draft, homes, directory, resources, userId, email, today }: FormProps) {
  const router = useRouter()
  const { kind } = draft
  const external = kind === 'visit' || kind === 'researcher'
  const [home, setHome] = useState(homes.length === 1 ? homes[0].id : '')
  const [campusId, setCampusId] = useState(draft.institution ?? resources.find(r => r.id === draft.resource)?.institution_id ?? '')
  const [start, setStart] = useState(today)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const host = directory.institutions.find(item => item.id === campusId)
  const partner = host?.partners.includes(home) ?? false
  const allowed = new Set(directory.policies.filter(policy => policy.institution_id === campusId &&
    acceptsApplication(policy.mode, kind, partner)).map(policy => policy.resource_id))
  const equipment = resources.filter(item => item.institution_id === campusId && allowed.has(item.id))
  const maxDate = new Date(today)
  maxDate.setUTCFullYear(maxDate.getUTCFullYear() + (external ? 2 : 8))
  const max = maxDate.toISOString().slice(0, 10)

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
      const result = await client.rpc('campus_access', { p_action: 'apply', p_data: data })
      if (result.error) {
        // Storage policies permit only the applicant's unlinked upload to be removed.
        if (typeof data.document_path === 'string') await client.storage.from(evidence).remove([data.document_path])
        setError(result.error.code === '23505' ? 'An application is already awaiting review. Check your history.' :
          result.error.code === 'P0001' ? result.error.message : 'Check your details and eligibility, then try again.')
        return
      }
      setSent(true)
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
      {kind === 'institution' ? <InstitutionFields email={email} /> : <>
        {kind === 'visit' && <>
          <p className={hint}>Your home college endorses the request first. The host university then decides whether to grant access.</p>
          <Field title="Home institution">
            <NativeSelect name="home_id" value={home} required onChange={e => {
              setHome(e.target.value)
              if (e.target.value === campusId) setCampusId('')
            }}>
              <option value="">Choose your college</option>
              {homes.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </NativeSelect>
          </Field>
        </>}
        <Field title={external ? 'Host university' : 'Home institution'}>
          <NativeSelect name="institution_id" value={host && (kind !== 'visit' || home !== campusId) ? campusId : ''}
            required onChange={e => setCampusId(e.target.value)}>
            <option value="">Choose an institution</option>
            {directory.institutions.filter(item => kind !== 'visit' || item.id !== home)
              .map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </NativeSelect>
        </Field>
        {host?.review_days && <p className={hint}>Expected review within {host.review_days} days.</p>}
        {external ? <>
          <Field title="Equipment">
            <NativeSelect key={campusId + home} name="resource_id" required disabled={!equipment.length}
              defaultValue={equipment.some(item => item.id === draft.resource) ? draft.resource : ''}>
              <option value="">Choose equipment</option>
              {equipment.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </NativeSelect>
          </Field>
          {host && (kind !== 'visit' || home) && !equipment.length && <p className={hint} role="status">
            No listed equipment here accepts this type of application. <Link href="/universities" className="font-medium text-link underline">Browse other universities</Link>
          </p>}
          <ProjectFields researcher={kind === 'researcher'} />
        </> : <>
          {host?.domain && <p className={hint}>Use your @{host.domain} address or ask your university to add your account email and enrollment details to its roster.</p>}
          <div className={grid}>
            <Field title="Student ID"><Input name="student_id" required maxLength={80} /></Field>
            <Field title="Academic year"><Input name="year" required maxLength={32} placeholder="e.g. Year 2" /></Field>
          </div>
          <Field title="Department">
            {host?.departments.length ? <NativeSelect key={host.id} name="department" required defaultValue="">
              <option value="">Choose a department</option>
              {host.departments.map(item => <option key={item} value={item}>{item}</option>)}
            </NativeSelect> : <Input name="department" required maxLength={120} />}
          </Field>
        </>}
        <div className={external ? grid : undefined}>
          {external && <Field title="First day of access">
            <Input type="date" name="valid_from" value={start} onChange={e => setStart(e.target.value)} min={today} max={max} required />
          </Field>}
          <Field title={external ? 'Last day of access' : 'Enrollment end date'}>
            <Input type="date" name="valid_until" min={start || today} max={max} required />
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
    <ProgressButton type="submit" pending={pending} pendingLabel="Submitting…" disabled={external && !equipment.length}>Submit application</ProgressButton>
  </form>
}

export function ReviewActions({ id, document, waiting }: { id: string; document: string | null; waiting: boolean }) {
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
        const { error } = await client.rpc('campus_access', { p_action: 'withdraw', p_data: { id } })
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
    {document && !confirm && <Button variant="outline" size="sm" disabled={pending} onClick={() => perform('download')}>Download PDF</Button>}
    {waiting && (confirm ? <>
      <ProgressButton pending={pending} pendingLabel="Withdrawing…" size="sm" variant="destructive" onClick={() => perform('withdraw')}>Confirm withdrawal</ProgressButton>
      <Button variant="ghost" size="sm" disabled={pending} onClick={() => setConfirm(false)}>Keep request</Button>
    </> : <Button variant="ghost" size="sm" disabled={pending} onClick={() => setConfirm(true)}>Withdraw</Button>)}
  </div>
}
