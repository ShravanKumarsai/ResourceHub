'use client'

import { calendarFile, calendarLinks } from '@/app/bookings/calendar'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'

export function CalendarActions({ id, title, start, end }: { id: string; title: string; start: string; end: string }) {
  const event = { id, title, start, end }
  const links = calendarLinks(event)
  function download() {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([calendarFile(event)], { type: 'text/calendar;charset=utf-8' }))
    link.download = 'resourcehub-' + id.slice(0,8) + '.ics'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(link.href), 5000)
  }
  return (
    <Dialog>
      <DialogTrigger render={<Button size="sm" variant="outline" />}>Add to calendar</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add to calendar</DialogTitle>
          <DialogDescription>
            Download the event or share the equipment name and time with a calendar provider. Changes to the booking will not update this copy.
          </DialogDescription>
        </DialogHeader>
        <Button onClick={download}>Download calendar file (.ics)</Button>
        <div className="flex justify-around gap-2 text-sm font-medium text-teal underline">
          <a href={links.google} rel="noopener noreferrer" target="_blank">Google Calendar ↗</a>
          <a href={links.outlook} rel="noopener noreferrer" target="_blank">Outlook ↗</a>
        </div>
      </DialogContent>
    </Dialog>
  )
}
