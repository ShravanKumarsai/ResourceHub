'use client'

import { useState } from 'react'
import { SectionCard } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { createClient } from '@/lib/supabase/client'
import type { Database } from '@/lib/supabase/database.types'

type Hours = Database['public']['Functions']['booking_hours']['Returns'][number]

export function BookingHours({ initial, institution }: { initial: Hours | null; institution: string }) {
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  if (!initial) return <p role="alert">Booking hours could not be loaded. Refresh this page to retry.</p>
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const data = new FormData(event.currentTarget)
    const open = Number(data.get('open'))
    const close = Number(data.get('close'))
    if (close <= open) return setMessage('Closing time must come after opening time.')
    setMessage('')
    setPending(true)
    try {
      const { error } = await createClient().rpc('set_booking_hours', {
        p_institution_id: institution, p_open: open, p_close: close,
        p_step: Number(data.get('step')), p_hold: Number(data.get('hold')),
      })
      if (error) throw error
      setMessage('Booking hours saved.')
    } catch {
      setMessage('Could not save these hours. Check your access and try again.')
    } finally {
      setPending(false)
    }
  }
  return (
    <SectionCard title="Booking hours" description="Set daily hours in the institution time zone above. Saving applies these rules to new requests. Existing reservations are unchanged.">
      <form onSubmit={save} className="max-w-xl space-y-4 text-sm">
        <fieldset className="grid min-w-0 gap-4 sm:grid-cols-2" disabled={pending}>
          {(['open', 'close'] as const).map((name) => (
            <label key={name}>{name === 'open' ? 'Opens' : 'Closes'}
              <NativeSelect className="mt-1" name={name} defaultValue={name === 'open' ? initial.opening_hour : initial.closing_hour}>
                {Array.from({length: 23}, (_, i) => i + (name === 'close' ? 1 : 0)).map(hour => (
                  <option key={hour} value={hour}>{String(hour).padStart(2,'0')}:00</option>
                ))}
              </NativeSelect>
            </label>
          ))}
          <label>Time intervals
            <NativeSelect className="mt-1" name="step" defaultValue={initial.step_minutes}>
              {[15,30,60].map(step => <option key={step} value={step}>{step} minutes</option>)}
            </NativeSelect>
          </label>
          <label>Offer hold (minutes)
            <Input className="mt-1" type="number" name="hold" defaultValue={initial.hold_minutes} min={5} max={1440} required />
          </label>
        </fieldset>
        <p className="text-ink-muted">Hold an opening for the next student for 5–1440 minutes, or until the session starts.</p>
        <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save booking hours'}</Button>
        <p role="status">{message}</p>
      </form>
    </SectionCard>
  )
}
