'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/lib/format'
import { createClient } from '@/lib/supabase/client'
import type { QueueBooking } from '@/app/bookings/workspace'

type Roster = {
  seats: number
  token: string | null
  attendees: { name: string; eligible: boolean }[]
}

export function GroupRoster({ booking, manager = false }: {
  booking: Pick<QueueBooking, 'id' | 'purpose' | 'status' | 'startsAt'>
  manager?: boolean
}) {
  const [roster, setRoster] = useState<Roster>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [revoke, setRevoke] = useState(false)
  if (!booking.purpose.startsWith('[Group request for ') || !['pending', 'approved', 'in_use'].includes(booking.status)) return null

  async function load(action: 'group' | 'invite' | 'rotate') {
    if (busy) return
    setBusy(true)
    setError(false)
    setRevoke(false)
    try {
      const result = await createClient().rpc('booking_intent', { p_action: action, p_data: { booking: booking.id } })
      if (result.error || !result.data) throw result.error
      setRoster(result.data as Roster)
    } catch {
      setError(true)
      setRoster(undefined)
    } finally {
      setBusy(false)
    }
  }

  const link = !manager && roster?.token ? window.location.origin + '/student/bookings#group=' + roster.token : ''
  return <details className="w-full min-w-0 max-w-md rounded-lg border border-line px-3 text-left text-sm"
    onToggle={event => { if (event.currentTarget.open) void load('group') }}>
    <summary className="min-h-11 cursor-pointer py-3 font-medium">{manager ? 'Check attendees' : 'Group & invitations'}</summary>
    <div className="grid min-w-0 gap-2 pb-3 leading-5" aria-busy={busy}>
      {busy && <p role="status">Checking attendees…</p>}
      {error && <p role="alert">This group is unavailable. Check the booking status.</p>}
      {roster && !busy && <>
        <strong>{roster.attendees.length} of {roster.seats - 1} guests joined</strong>
        {roster.attendees.map((guest, index) => <p className="break-words" key={index}>
          {guest.name} · {guest.eligible ? 'Eligible' : 'Access or training required'}
        </p>)}
        <p className="text-ink-muted">The lead borrower remains responsible for checkout. Each guest needs their own access and training.</p>
        {!manager && Date.parse(booking.startsAt) > Date.now() && (link ? <>
          <p>Send only to your group. Sign in before opening the link. Changing the time requires new invitations.</p>
          <input className="h-11 w-full min-w-0 rounded-md border border-line px-2" readOnly value={link} aria-label="Private invitation link" onFocus={event => event.target.select()} />
          <Button type="button" onClick={async () => {
            try { await navigator.clipboard.writeText(link); toast.success('Private link copied') }
            catch { toast.error('Select the invitation link above and copy it manually.') }
          }}>Copy private link</Button>
          {revoke ? <>
            <p role="alert">This removes all guests and invalidates the previous link.</p>
            <Button type="button" variant="outline" onClick={() => setRevoke(false)}>Keep current link</Button>
            <Button type="button" onClick={() => load('rotate')}>Remove guests and replace link</Button>
          </> : <Button type="button" variant="outline" onClick={() => setRevoke(true)}>Reset invitation</Button>}
        </> : <Button type="button" onClick={() => load('invite')}>Create private link</Button>)}
      </>}
      {!busy && <Button type="button" variant="link" onClick={() => load('group')}>Refresh attendees</Button>}
    </div>
  </details>
}

type Invitation = { restricted?: boolean; name: string; starts: string; ends: string; status: string; joined: boolean }

function InvitationCard({ token, close }: { token: string; close: () => void }) {
  const [invitation, setInvitation] = useState<Invitation>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const abort = new AbortController()
    void createClient().rpc('booking_intent', { p_action: 'inspect', p_data: { token } })
      .abortSignal(abort.signal).then(({ data, error }) => {
        if (abort.signal.aborted) return
        if (error || !data) setError('Invitation unavailable. Check your access, training and the latest link from the borrower.')
        else setInvitation(data as Invitation)
      })
    return () => abort.abort()
  }, [token])

  async function respond() {
    if (!invitation || busy) return
    setBusy(true)
    setError('')
    try {
      const { data, error } = await createClient().rpc('booking_intent', {
        p_action: invitation.joined ? 'leave' : 'join', p_data: { token },
      })
      if (error?.code === '23514') return setError('All guest places are taken.')
      if (error || !data) throw error
      if (invitation.restricted) close()
      else setInvitation(invitation.joined ? { ...invitation, joined: false } : data as Invitation)
      toast.success(invitation.joined ? 'You left this group' : 'You joined this group')
    } catch {
      setError('Could not update your place. Check the invitation and try again.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="surface-panel grid gap-3 p-4 text-sm" aria-label="Group invitation">
    <h2 className="text-base font-semibold">{invitation?.joined ? 'You joined this group' : 'Group invitation'}</h2>
    {!invitation && !error && <p role="status">Checking eligibility…</p>}
    {error && <p role="alert">{error}</p>}
    {invitation?.restricted && <p>Access or availability has changed. You can still leave the group.</p>}
    {invitation && !invitation.restricted && <>
      <p>{invitation.name} · {invitation.status === 'approved' ? 'Confirmed' : 'Awaiting approval'}</p>
      <p>{formatDateTime(invitation.starts)} – {formatDateTime(invitation.ends)} IST</p>
      <p>Joining shares your name and eligibility with the borrower and manager. Only the borrower can check out the resource. Keep this link to leave later.</p>
    </>}
    <div className="flex flex-wrap gap-2">
      {invitation && <Button type="button" disabled={busy} onClick={respond}>{invitation.joined ? 'Leave group' : 'Join group'}</Button>}
      <Button type="button" variant="outline" disabled={busy} onClick={close}>Dismiss</Button>
    </div>
  </section>
}

export function GroupInvitation() {
  const [token, setToken] = useState('')
  useEffect(() => {
    const sync = () => setToken(/^#group=([\da-f-]{36})$/i.exec(window.location.hash)?.[1] ?? '')
    sync()
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  return token ? <InvitationCard token={token} key={token} close={() => {
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
    setToken('')
  }} /> : null
}
