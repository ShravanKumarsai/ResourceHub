'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { Database } from '@/lib/supabase/database.types'
import { formatDateTime } from '@/lib/format'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { NativeSelect } from '@/components/ui/native-select'

type Note = Database['public']['Tables']['service_notes']['Row']

export function ServiceNotes({ booking, complete }: { booking?: string; complete?: boolean }) {
  const [notes, setNotes] = useState<Note[]>([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let current = true
    let query = createClient().from('service_notes').select('*').order('created_at', { ascending: false })
    if (booking) query = query.eq('booking_id', booking)
    else query = query.eq('needs_review', true)
    void query.limit(booking ? 20 : 100).then(({ data, error }) => {
      if (!current) return
      if (error) setMessage('Unable to load maintenance history.')
      else setNotes(data)
    })
    return () => { current = false }
  }, [booking, version])

  async function submit(event: React.FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    setBusy(true)
    try {
      const { error } = await createClient().rpc('repair_update', {
        p_booking: id, p_state: booking ? String(values.get('stage')) : 'Safety verified',
        p_due: booking ? new Date(values.get('due') + '+05:30').toISOString() : null,
        p_update: String(values.get('summary')).trim(), p_private: String(values.get('private') ?? '').trim(),
      })
      if (error) return setMessage('Check your access, repair status and details. The next update must be within 90 days.')
      form.reset()
      setMessage(booking ? 'Update sent to affected students.' : 'Safety review recorded. The assigned manager can now close the repair.')
      setVersion(v => v + 1)
    } catch { setMessage('Update unconfirmed. Check the history before trying again.') }
    finally { setBusy(false) }
  }

  function editor(id: string) {
    return <form className="mt-3 grid gap-3 text-sm" onSubmit={event => void submit(event, id)}>
      {booking && <>
        <label>Repair stage<NativeSelect name="stage"><option>Diagnosing</option><option>Parts ordered</option><option>Testing</option></NativeSelect></label>
        <label>Next update (IST)<Input type="datetime-local" name="due" required /></label>
        <label>Technician, parts and internal notes (staff only)<Textarea name="private" maxLength={1000} /></label>
      </>}
      <label>{booking ? 'Student update, including estimated return if known' : 'Independent inspection findings'}
        <Textarea name="summary" required minLength={10} maxLength={400} />
      </label>
      {!booking && <label><input type="checkbox" required /> I independently inspected this unit and verified safe operation.</label>}
      <Button className="justify-self-start" disabled={busy}>{booking ? 'Send maintenance update' : 'Verify safety'}</Button>
    </form>
  }

  const visible = booking ? notes : notes.filter((n,i) => n.stage === 'Testing' && notes.findIndex(a => a.booking_id === n.booking_id) === i)
  if (!booking && !visible.length && !message) return null
  return <details className="my-3 rounded-lg border bg-white p-3 text-sm" open={!booking || undefined}>
    <summary className="cursor-pointer font-semibold">{booking ? 'Service history and updates' : 'Independent safety reviews'}</summary>
    {visible.map(n => <div className="mt-3 space-y-1 border-t pt-2 wrap-anywhere" key={n.id}>
      <p className="font-semibold">{n.asset_name} · {n.stage} · {formatDateTime(n.created_at)}</p>
      <p>{n.summary}</p>
      {n.staff_note && <p>Staff only · {n.staff_note}</p>}
      {n.next_update && <p>Next update by {formatDateTime(n.next_update)}</p>}
      {!booking && <><p>Booking {n.booking_id}</p>{editor(n.booking_id)}</>}
    </div>)}
    {booking && !complete && <>
      <p className="mt-2">For supervised equipment, share a testing update and ask a campus administrator to verify safety before closing the repair.</p>
      {editor(booking)}
    </>}
    <p role="status">{message}</p>
  </details>
}
