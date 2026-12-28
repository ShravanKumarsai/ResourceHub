'use client'

import { memo, useState } from 'react'
import { CalendarSync } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { calendarFile, calendarLinks, type CalendarEvent } from '@/app/bookings/calendar'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'

export const CalendarActions = memo(function CalendarActions(event: CalendarEvent) {
  const { id, cancelled } = event
  function download() {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([calendarFile(event)], { type: 'text/calendar;charset=utf-8' }))
    link.download = 'resourcehub-' + id.slice(0,8) + '.ics'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(link.href), 5000)
  }
  return (
    <Dialog>
      <DialogTrigger render={<Button size="sm" variant="outline" />}>{cancelled ? 'Calendar cancellation' : 'Add to calendar'}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add to calendar</DialogTitle>
          <DialogDescription>
            Download the event or share the equipment name and time with a calendar provider. If you imported a previous copy, delete the old event first. For cancellations remove it from your calendar.
          </DialogDescription>
        </DialogHeader>
        <Button onClick={download}>Download calendar file (.ics)</Button>
        {!cancelled && <ProviderLinks {...event} />}
      </DialogContent>
    </Dialog>
  )
})

// Dialog content mounts on demand. Build provider URLs only for the event being opened.
function ProviderLinks(event: CalendarEvent) {
  const links = calendarLinks(event)
  return (
    <div className="flex flex-wrap justify-around gap-2 text-sm font-medium text-teal underline">
      <a className="inline-flex min-h-11 items-center" href={links.google} rel="noopener noreferrer" target="_blank">Google Calendar ↗</a>
      <a className="inline-flex min-h-11 items-center" href={links.outlook} rel="noopener noreferrer" target="_blank">Outlook ↗</a>
    </div>
  )
}

export function CalendarFeed() {
  const [url,setUrl] = useState('')
  const [busy,setBusy] = useState(false)
  async function update(enable: boolean) {
    setBusy(true)
    try {
      const { data, error } = await createClient().rpc('set_booking_calendar', {p_enable: enable})
      if (error || (enable && !data)) throw new Error()
      setUrl(data ? location.origin + '/api/booking-calendar?key=' + data : '')
      toast.success(data ? 'Private link created. Any previous link has expired.' : 'Calendar access revoked')
    } catch { toast.error('Could not update the subscription. Try again.') }
    finally { setBusy(false) }
  }
  return <Dialog onOpenChange={open => { if (!open) setUrl('') }}>
    <DialogTrigger render={<Button variant="outline" />}><CalendarSync aria-hidden /> Calendar sync</DialogTrigger>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Private calendar subscription</DialogTitle>
        <DialogDescription>Anyone with this link can read equipment names, dates, cancellations and booking IDs. Never share it. Creating a new link disables the previous one.</DialogDescription>
      </DialogHeader>
      <p className="text-sm">Choose Subscribe from URL in your calendar and paste the link. Refreshes may take hours. Revoking stops future updates. Remove any saved copies separately.</p>
      {url && <label className="grid min-w-0 gap-2 rounded-lg bg-teal-soft p-3 text-sm motion-safe:animate-in motion-safe:fade-in duration-150">Copy now. This link is shown only once.
        <input className="min-w-0 rounded-lg border p-2" readOnly value={url} onFocus={e => e.target.select()} />
      </label>}
      <Button disabled={busy} onClick={() => update(true)}>Create new private link</Button>
      <Button variant="outline" disabled={busy} onClick={() => update(false)}>Revoke existing link</Button>
    </DialogContent>
  </Dialog>
}
