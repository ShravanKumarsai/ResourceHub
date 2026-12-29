'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { SectionCard } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatDateTime } from '@/lib/format'

type Inspection = { id: string; name: string; campus: string; tag: string | null; evidence: string; next: string; date: string; own: boolean }
export type LabData = {
  tag: string | null; pool: string | null; grace: number; due: string | null; turnaround: number; supervised: boolean
  checks: { evidence: string; next_due: string; status: string; created_at: string }[]
  late: { id: string; name: string; start: string; end: string }[]
  offers: { starts_at: string; deadline: string; read_at: string | null; posted: string; sent: string | null }[]
}

const guidance: Record<string, string> = {
  settings: 'Check the date and asset tag. Existing bookings must keep their grace period, setup time and pooled units.',
  inspect: 'Enter a later date and a service reference. A review may already be pending.',
  no_show: 'Check the booking, active collection passes and grace period before trying again.',
  appeal: 'Check your explanation and the seven-day deadline. Only one appeal is allowed.',
  approve: 'Sign in with two-step verification and check the proposed expiry date.',
  reject: 'Sign in with two-step verification and refresh the review list.',
}

function LabForm({ action, data, label, children }: {
  action: string; data: Record<string, string>; label: string; children?: ReactNode
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  return <form className="grid gap-3 text-sm" onSubmit={async e => {
    e.preventDefault()
    const fields = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
    setBusy(true)
    setStatus('')
    try {
      const { error } = await createClient().rpc('lab_operations', { p_action: action, p_data: { ...data, ...fields } })
      if (error) return setStatus(guidance[action])
      setStatus('Saved.')
      router.refresh()
    } catch { setStatus('Connection interrupted. Refresh to check the result.') }
    finally { setBusy(false) }
  }}>
    {children}
    <Button type="submit" disabled={busy} variant={['no_show','reject'].includes(action) ? 'destructive' : 'default'}>
      {busy ? 'Saving…' : label}
    </Button>
    <p role="status" className="empty:hidden">{status}</p>
  </form>
}

function LabelCode({ resource, tag }: { resource: string; tag: string }) {
  const [link, setLink] = useState('')
  useEffect(() => { setLink(new URL('/owner/handover?asset=' + resource, window.location.origin).href) }, [resource])
  return <div className="flex flex-wrap items-center gap-3">
    {link && <QRCodeSVG title={'Supervised handover for ' + tag} value={link} size={148} marginSize={4} />}
    <div className="min-w-0 flex-1 basis-36 space-y-2">
      <p className="font-semibold wrap-anywhere">{tag}</p>
      <p className="text-ink-muted">Scan with your phone camera or search the tag in Handover history. Verify the student and reference before release.</p>
      <Button variant="outline" className="print:hidden" onClick={() => window.print()}>Print label</Button>
    </div>
  </div>
}

export function LabControls({ resource, data }: { resource: string; data: LabData }) {
  return <div className="grid items-start gap-5 text-sm lg:grid-cols-2">
    <div className="space-y-5">
      <SectionCard title="Availability rules" description="Setup time protects both ends of a confirmed booking. The grace period starts at the scheduled collection time.">
        <LabForm action="settings" data={{ resource }} label="Save rules">
          <div className="grid gap-3 sm:grid-cols-2">
            <label>Setup (minutes)<Input type="number" required name="turnaround" min={0} max={180} defaultValue={data.turnaround}/></label>
            <label>Grace (minutes)<Input type="number" required name="grace" min={5} max={120} defaultValue={data.grace}/></label>
          </div>
          <label>Unit pool (optional)<Input name="pool" minLength={2} maxLength={60} defaultValue={data.pool ?? ''} placeholder="e.g. Optics benches"/></label>
          <p className="text-ink-muted">Add an internal asset tag in resource settings first. Use the same pool name on interchangeable units you manage in the same campus and category. Pooled units require supervised collection.</p>
          <label>Cleared through (IST)<Input name="due" type="date" readOnly={!!data.due} defaultValue={data.due ?? ''}/></label>
          <p className="text-ink-muted">After this date bookings stop. Once set, only an independent inspection review can extend it.</p>
        </LabForm>
      </SectionCard>
      <SectionCard title="Calibration & safety" description="An independent campus administrator must approve each renewal.">
        {!data.due ? <p>Set the first clearance date above to start tracking.</p> :
          data.checks.some(c => c.status === 'pending') ? <p role="status">Awaiting administrator review.</p> :
          <LabForm action="inspect" data={{ resource }} label="Request clearance">
            <label>Certificate reference and service notes<Input required name="evidence" minLength={10} maxLength={500}/></label>
            <label>Next inspection due (IST)<Input required name="next" type="date" min={data.due}/></label>
          </LabForm>}
        <ul className="divide-y">{data.checks.map(check => <li className="mt-3 pt-3 wrap-anywhere" key={check.created_at}>
          <strong className="capitalize">{check.status}</strong> · Due {check.next_due}<p>{check.evidence}</p>
        </li>)}</ul>
      </SectionCard>
    </div>
    <div className="space-y-5">
      <SectionCard title="Collection label">
        {data.tag && data.supervised ? <LabelCode resource={resource} tag={data.tag} /> :
          <p>Add a tag and enable supervised collection in resource settings or assign this unit to a pool.</p>}
      </SectionCard>
      <SectionCard title="Missed collections" description="Check attendance first. Releasing a booking cancels it and offers any remaining full slots to the next eligible borrower. Students have seven days to appeal.">
        {!data.late.length && <p>No collections past the grace period.</p>}
        {data.late.map(item => <LabForm key={item.id} action="no_show" data={{ resource, booking: item.id }} label="Release missed booking">
          <p>{item.name} · {formatDateTime(item.start)} – {formatDateTime(item.end)}</p>
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" required /> I verified the student did not collect this unit.</label>
        </LabForm>)}
      </SectionCard>
      <SectionCard title="Recent queue offers" description="Only an inbox read before the deadline confirms a timely acknowledgement.">
        {!data.offers.length && <p>No offers yet.</p>}
        <ul className="divide-y">{data.offers.map((offer, i) => <li className="py-3 first:pt-0" key={i}>
          <p className="font-semibold">Session · {formatDateTime(offer.starts_at)}</p>
          <p>Posted {formatDateTime(offer.posted)} · Claim by {formatDateTime(offer.deadline)}</p>
          {offer.sent && <p>Provider accepted {formatDateTime(offer.sent)}</p>}
          <p>{offer.read_at ? (Date.parse(offer.read_at) < Date.parse(offer.deadline) ? 'Read on time' : 'Read late') + ' · ' + formatDateTime(offer.read_at) : 'Read time unconfirmed'}</p>
        </li>)}</ul>
      </SectionCard>
    </div>
  </div>
}

export function InspectionReviews({ rows }: { rows: Inspection[] }) {
  return rows.length ? <div className="grid items-start gap-4 sm:grid-cols-2">{rows.map(item =>
    <SectionCard key={item.id} title={item.name} description={item.campus + ' · ' + (item.tag || 'Untagged')}>
      <p className="text-sm text-ink-muted">Submitted {formatDateTime(item.date)} · Proposed expiry {item.next}</p>
      <p className="my-4 wrap-anywhere">{item.evidence}</p>
      {item.own ? <p>Another administrator must review your submission.</p> : <div className="grid gap-3 sm:grid-cols-2">
        <LabForm action="approve" data={{ id: item.id }} label="Approve" />
        <LabForm action="reject" data={{ id: item.id }} label="Reject" />
      </div>}
    </SectionCard>)}</div> : <p>No inspections awaiting review.</p>
}

export function MissedCollections({ rows }: { rows: { booking: string; name: string; start: string; until: string; appeal: string | null }[] }) {
  return rows.length ? <SectionCard title="Missed collections" description="Your slot was released. Appeal once within seven days for an administrator to review. An appeal does not restore your booking.">
    {rows.map(item => <div className="mb-4 space-y-3" key={item.booking}>
      <p className="text-sm font-semibold">{item.name} · {formatDateTime(item.start)}</p>
      {item.appeal ? <p>Appeal submitted. Follow up in Incidents.</p> :
        <LabForm action="appeal" data={{ booking: item.booking }} label="Submit appeal">
          <label>What happened? Appeal by {formatDateTime(item.until)}
            <Input required name="evidence" minLength={10} maxLength={500}/></label>
        </LabForm>}
    </div>)}
  </SectionCard> : null
}
