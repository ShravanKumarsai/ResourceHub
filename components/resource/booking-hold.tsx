'use client'

import { useEffect, useEffectEvent, useState } from 'react'
import { Timer } from 'lucide-react'
import { toast } from 'sonner'
import type { getBookingAvailability } from '@/app/bookings/actions'
import { Button } from '@/components/ui/button'
import { createClient } from '@/lib/supabase/client'
import { formatDateTime } from '@/lib/format'

type Hold = NonNullable<Awaited<ReturnType<typeof getBookingAvailability>>['hold']>

function Expiry({ until, checkedAt, recheck }: { until: string; checkedAt: string; recheck: () => void }) {
  const [remaining, setRemaining] = useState(() => Date.parse(until) - Date.parse(checkedAt))
  const expire = useEffectEvent(recheck)
  useEffect(() => {
    const deadline = Date.now() + Date.parse(until) - Date.parse(checkedAt)
    const timer = window.setInterval(() => {
      const left = deadline - Date.now()
      if (left <= 0) {
        window.clearInterval(timer)
        expire()
      }
      setRemaining(left)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [until, checkedAt])
  const seconds = Math.max(0, Math.ceil(remaining / 1000))
  return <span role="timer" aria-live="off" className="font-semibold tabular-nums">
    {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
  </span>
}

export function BookingHold({ hold, resource, range, offer, setHolding, recheck }: {
  hold: Hold
  resource: string
  range: { startsAt: string; endsAt: string }
  offer: boolean
  setHolding: (pending: boolean) => void
  recheck: () => void
}) {
  const { mine, blockedUntil, checkedAt } = hold
  if (!blockedUntil && !mine && !(offer && hold.allowed)) return null

  async function change() {
    setHolding(true)
    try {
      const result = await createClient().rpc('booking_intent', {
        p_action: mine ? 'release' : 'hold',
        p_data: mine ?? { resource, starts: range.startsAt, ends: range.endsAt },
      })
      if (result.error) throw result.error
      toast.success(mine ? 'Hold released' : 'Temporary hold started')
    } catch {
      toast.error('Could not update this hold. Checking availability again.')
    } finally {
      setHolding(false)
      recheck()
    }
  }

  const matches = mine && mine.resource === resource && Date.parse(mine.starts) === Date.parse(range.startsAt)
    && Date.parse(mine.ends) === Date.parse(range.endsAt)
  return <div className="grid gap-2 rounded-lg border border-line p-3 text-sm leading-5">
    {blockedUntil && <p>Another borrower is holding this time. Checking again in <Expiry until={blockedUntil} checkedAt={checkedAt} recheck={recheck} />.</p>}
    {mine && <p>{matches ? 'This time is held for you' : 'Your other hold starts ' + formatDateTime(mine.starts)} · <Expiry until={mine.expires} checkedAt={checkedAt} recheck={recheck} /> left. Submit to request the booking.</p>}
    {!mine && !blockedUntil && <p>Need time to fill this in? Hold this slot for up to 2 minutes. One hold every 10 minutes.</p>}
    {(mine || !blockedUntil) && <Button type="button" variant="outline" onClick={change}>
      <Timer aria-hidden /> {mine ? 'Release my hold' : 'Hold for 2 minutes'}
    </Button>}
  </div>
}
