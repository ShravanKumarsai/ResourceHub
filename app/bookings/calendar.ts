export type CalendarEvent = { id: string; title: string; start: string; end: string; updatedAt?: string; cancelled?: boolean }

function stamp(date: Date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

// RFC 5545 limits each physical line to 75 bytes, including continuation spaces.
function fold(line: string) {
  const encoder = new TextEncoder()
  let bytes = 0
  let result = ''
  for (const point of line) {
    const length = encoder.encode(point).length
    if (bytes + length > 75) {
      result += '\r\n '
      bytes = 1
    }
    result += point
    bytes += length
  }
  return result
}

function eventLines(event: CalendarEvent, now: Date) {
  const updated = event.updatedAt ? new Date(event.updatedAt) : now
  const title = event.title.replace(/[\\,;]/g, '\\$&').replace(/\r\n|\r|\n/g, '\\n')
  return [
    'BEGIN:VEVENT',
    'UID:' + encodeURIComponent(event.id) + '@resourcehub',
    'DTSTAMP:' + stamp(updated),
    'LAST-MODIFIED:' + stamp(updated),
    'SEQUENCE:' + Math.max(0, Math.floor(updated.getTime()/1000) - 1577836800),
    'DTSTART:' + stamp(new Date(event.start)),
    'DTEND:' + stamp(new Date(event.end)),
    'SUMMARY:' + title,
    event.cancelled ? 'STATUS:CANCELLED' : 'STATUS:CONFIRMED',
    'END:VEVENT',
  ]
}

export function calendarFile(events: CalendarEvent | CalendarEvent[], now = new Date()) {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ResourceHub//Equipment reservations//EN',
    ...(Array.isArray(events) ? events : [events]).flatMap(event => eventLines(event, now)),
    'END:VCALENDAR',
    '',
  ].map(fold).join('\r\n')
}

// Only the event name and times go into provider links. Keep purpose, identifiers,
// requester details and safety information out of third-party query strings.
export function calendarLinks(event: CalendarEvent) {
  const start = new Date(event.start)
  const end = new Date(event.end)
  return {
    google: 'https://calendar.google.com/calendar/render?' + new URLSearchParams({
      action: 'TEMPLATE', text: event.title, dates: stamp(start) + '/' + stamp(end),
    }),
    outlook: 'https://outlook.office.com/calendar/0/deeplink/compose?' + new URLSearchParams({
      path: '/calendar/action/compose', rru: 'addevent', subject: event.title,
      startdt: start.toISOString(), enddt: end.toISOString(),
    }),
  }
}
