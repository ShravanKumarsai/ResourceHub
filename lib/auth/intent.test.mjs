import test from 'node:test'
import assert from 'node:assert/strict'
import { bookingIntent, studentHref, authHref, restoreIntent } from './intent.ts'
import { campusName, hasCampusName } from './campus.ts'

const resource = '13000000-0000-4000-b000-000000000001'
const now = Date.parse('2026-12-01T10:00:00+05:30')
const input = { resource, campus: resource, date:'2026-12-01', start:'10:30', end:'11:30' }

test('sign-in carries a slot through verification and expires after 24 hours', () => {
  const draft = bookingIntent(input, now)
  const cookie = encodeURIComponent(JSON.stringify(draft))
  assert.deepEqual(restoreIntent(resource, cookie, null, now), draft)
  assert.deepEqual(restoreIntent(undefined, undefined, draft, now), draft)
  assert.equal(restoreIntent(undefined, undefined, draft, now + 86400000), undefined)
  assert.ok(authHref('/register', draft).includes('start=10%3A30'))
  assert.ok(studentHref(draft).startsWith('/student/explore/' + resource + '?date=2026-12-01'))
})

test('drafts cannot redirect, persist stale slots or switch resource', () => {
  assert.equal(bookingIntent({resource:'//evil.test'}), undefined)
  assert.equal(bookingIntent({...input, date:'2027-02-29'}, now).date, undefined)
  assert.equal(bookingIntent({...input, start:'09:30'}, now).start, undefined)
  assert.equal(bookingIntent({...input, end:'09:30'}, now).start, undefined)
  assert.equal(restoreIntent(resource, '%bad', {...input,resource:resource.replace(/1$/, '2'),expires:now+2000}, now).date, undefined)
  assert.equal(restoreIntent(null, undefined, input, now), undefined)
})

test('placeholder identities never pass campus readiness', () => {
  assert.equal(campusName(' Your  Institution NAME '), 'Institution name pending')
  assert.equal(hasCampusName('Institution name pending'), false)
  assert.equal(campusName('Campus A '), 'Campus A')
})
