'use client'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'

export function RequestReview({ id, label, status }: { id: string; label: string; status: string }) {
  const [state, setState] = useState(status)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function save(form: FormData) {
    setPending(true)
    setError('')
    const value = form.get('status')
    const next = value === 'closed' || value === 'on_hold' ? value : 'reviewing'
    try {
      const result = await createClient().from('account_requests').update({status:next})
        .eq('id',id).eq('status',state).select('id').single()
      if (result.error || !result.data) throw result.error
      setState(next)
    } catch {
      setError('Update unavailable. Refresh and check your access. Another administrator must review your own request.')
    } finally { setPending(false) }
  }
  return <form action={save} className="flex flex-wrap items-center gap-3 border-t border-line pt-3 text-sm">
    <p role="status" className="wrap-anywhere">{label} · <strong>{state.replace('_',' ')}</strong></p>
    {state !== 'closed' && <>
      <NativeSelect key={state} name="status" aria-label={'Review status for ' + label} defaultValue={state === 'submitted' ? 'reviewing' : state}>
        <option value="reviewing">Reviewing</option><option value="on_hold">On hold</option><option value="closed">Closed</option>
      </NativeSelect>
      <Button type="submit" disabled={pending}>Update status</Button>
    </>}
    {error && <p role="alert">{error}</p>}
  </form>
}
