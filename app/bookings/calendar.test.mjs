import test from 'node:test'
import assert from 'node:assert/strict'
import { calendarFile, calendarLinks } from './calendar.ts'

const meeting = { id: '1234', title: 'Testing, नमस्ते'.repeat(8)+'\nRoom; 1', start: '2030-04-01T14:00:00+05:30', end: '2030-04-01T15:30:00+05:30' }

test('calendar downloads preserve Unicode and delimiters, and use UTC', () => {
  const ics = calendarFile(meeting)
  assert.ok(ics.split('\r\n').every(line => Buffer.byteLength(line)<=75))
  assert.match(ics, /DTSTART:20300401T083000Z/)
  assert.match(ics, /DTEND:20300401T100000Z/)
  assert.ok(ics.replaceAll('\r\n ','').includes('\\nRoom\\; 1'))
})
test('provider links include the correct session time without the internal booking ID', () => {
  const links = calendarLinks(meeting)
  assert.equal(new URL(links.google).searchParams.get('dates'), '20300401T083000Z/20300401T100000Z')
  assert.equal(new URL(links.outlook).searchParams.get('subject'), meeting.title)
  assert.ok(!Object.values(links).join('').includes(meeting.id))
})
test('feed preserves the UID and increments sequence after cancellation', () => {
  const before = calendarFile({ ...meeting, updatedAt: '2030-01-15T10:00:00Z' })
  const after = calendarFile([{ ...meeting, updatedAt: '2030-01-16T10:00:00Z', cancelled: true }, { ...meeting, id:'other' }])
  assert.match(before, /UID:1234@resourcehub/)
  assert.match(after, /UID:1234@resourcehub/)
  assert.match(after, /LAST-MODIFIED:20300116T100000Z/)
  assert.match(after, /STATUS:CANCELLED/)
  assert.equal(after.match(/BEGIN:VEVENT/g).length, 2)
  assert.ok(Number(after.match(/SEQUENCE:(\d+)/)[1]) > Number(before.match(/SEQUENCE:(\d+)/)[1]))
})
