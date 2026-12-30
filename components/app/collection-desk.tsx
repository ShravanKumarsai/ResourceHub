'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatDateTime } from '@/lib/format'

type Request = { id: string; resourceId: string; resource: string; student: string; tag: string | null; expires: string }

export function CollectionDesk({ asset }: { asset?: string }) {
  const [selected, setSelected] = useState(asset)
  const [search, setSearch] = useState('')
  const [requests, setRequests] = useState<Request[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const visible = requests.filter(item => (!selected || selected === item.resourceId) &&
    (item.tag || '').toLowerCase().includes(search.trim().toLowerCase()))

  async function refresh(id?: string, reference?: string) {
    setBusy(true)
    setMessage('')
    try {
      const supabase = createClient()
      if (id) {
        const { error } = await supabase.rpc('collection_desk', { p_action: 'release', p_booking: id, p_reference: reference })
        if (error) return setMessage('Check the reference and asset tag. Refresh if the request expired.')
        setMessage('Release authorised. Ask the student to check the release and complete checkout now.')
      }
      const result = await supabase.rpc('collection_desk', { p_action: 'queue' })
      if (result.error || !Array.isArray(result.data)) throw Error()
      setRequests(result.data as Request[])
    } catch {
      setMessage('Unable to verify current releases. Refresh before handing over an item.')
    } finally { setBusy(false) }
  }
  useEffect(() => { void refresh() }, [])

  return <section className="surface-panel mb-5 space-y-3 p-4 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">Supervised collections</h2>
      <Button variant="outline" disabled={busy} onClick={() => void refresh()}>Refresh requests</Button>
    </div>
    <div className="flex flex-wrap items-end gap-2">
      {selected ? <p className="py-3">Showing only the scanned unit.</p> :
        <label>Find by asset tag<Input type="search" value={search} onChange={e => setSearch(e.target.value)} /></label>}
      {(selected || search) && <Button variant="outline" onClick={() => { setSearch(''); setSelected(undefined) }}>Show all units</Button>}
    </div>
    {!busy && !message && !visible.length && <p className="text-ink-muted">No matching students waiting for release.</p>}
    {visible.map(item => <form key={item.id} className="space-y-2 border-t pt-3" onSubmit={e => {
      e.preventDefault()
      void refresh(item.id, String(new FormData(e.currentTarget).get('reference')))
    }}>
      <p className="font-semibold wrap-anywhere">{item.resource} · {item.student} · {item.tag || 'Check listing label'}</p>
      <p>Match the student ID and physical label, then enter their reference by {formatDateTime(item.expires)}. Hand over only after checkout succeeds.</p>
      <div className="flex flex-wrap items-end gap-2">
        <label>Student reference<Input name="reference" autoComplete="off" required pattern="[a-fA-F0-9]{8}" maxLength={8} /></label>
        <Button disabled={busy}>Authorise release</Button>
      </div>
    </form>)}
    <p role="status">{message}</p>
  </section>
}

export function CollectionShift({ id }: { id: string }) {
  const [status, setStatus] = useState('')
  async function save(form: FormData | null) {
    setStatus('Saving…')
    try {
      const { error } = await createClient().rpc('assign_collection_shift', {
        p_resource: id, p_membership: form ? String(form.get('member')).trim() : null,
        p_until: form ? new Date(form.get('until') + '+05:30').toISOString() : null,
      })
      setStatus(error ? 'Choose another active campus manager and a future end within seven days.' :
        form ? 'Collection shift assigned. The manager has been notified.' : 'Collection shift ended.')
    } catch { setStatus('Check your connection and the shift end time.') }
  }
  return <details className="rounded-lg border p-3">
    <summary className="cursor-pointer font-semibold">Delegate supervised collections</summary>
    <form className="mt-3 grid gap-3" onSubmit={e => { e.preventDefault(); void save(new FormData(e.currentTarget)) }}>
      <p>Grant release access for this resource only, for up to seven days. A new assignment replaces the current shift.</p>
      <label>Manager membership ID<Input name="member" required maxLength={36}/></label>
      <label>End of shift (IST)<Input name="until" type="datetime-local" required /></label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={status==='Saving…'}>Assign shift</Button>
        <Button type="button" variant="outline" disabled={status==='Saving…'} onClick={() => void save(null)}>End shift</Button>
      </div>
      <p role="status">{status}</p>
    </form>
  </details>
}
