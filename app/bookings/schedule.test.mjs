import assert from 'node:assert/strict'
import test from 'node:test'
import { handoverAction, allowedEnds, initialSlot, parseUtcDate, sessionPhase } from './schedule.ts'

test('booking dates reject rollover, missing timezones and non-string values', () => {
  assert.equal(parseUtcDate('2028-02-29T08:00:00Z').toISOString(), '2028-02-29T08:00:00.000Z')
  for (const input of ['2027-02-29T08:00:00Z', '2027-04-31T08:00:00.000Z', '2027-04-30T08:00:00', 1, null]) {
    assert.equal(parseUtcDate(input), null)
  }
})

test('checkout opens at the exact start and closes at the end, even across midnight', () => {
  const start = '2028-02-29T23:30:00Z'
  const end = '2028-03-01T00:30:00Z'
  assert.equal(sessionPhase(start, end, Date.parse(start) - 1), 'upcoming')
  assert.equal(sessionPhase(start, end, Date.parse(start)), 'due')
  assert.equal(sessionPhase(start, end, Date.parse(end) - 1), 'due')
  assert.equal(sessionPhase(start, end, Date.parse(end)), 'past')
})

test('end time respects opening hours and resource duration, including offered slots', () => {
  assert.deepEqual(allowedEnds('09:00', 1), ['09:30', '10:00'])
  assert.deepEqual(allowedEnds('19:30', 4), ['20:00'])
  assert.deepEqual(allowedEnds('07:30', 1), [])
  const params = new URLSearchParams('date=2028-02-29&start=10:00&end=12:00')
  assert.deepEqual(initialSlot(params, 2), { date: '2028-02-29', start: '10:00', end: '12:00' })
  assert.equal(initialSlot(params, 1).date, '')
  params.set('date', '2028-02-30')
  assert.equal(initialSlot(params, 2).date, '')
})

test('only current approvals allow collection and overdue loans remain returnable', () => {
  const start = '2026-12-23T15:00:00+05:30'
  const end = '2026-12-23T16:00:00+05:30'
  const open = Date.parse(start)
  const close = Date.parse(end)
  assert.equal(handoverAction('approved', start, end, open - 1), 'upcoming')
  assert.equal(handoverAction('approved', start, end, open), 'checkout')
  assert.equal(handoverAction('approved', start, end, close), null)
  assert.equal(handoverAction('approved', '', end, open), null)
  for (const status of ['in_use', 'in-use']) {
    assert.equal(handoverAction(status, start, end, close + 86400000), 'return')
  }
  for (const status of ['pending', 'rejected', 'cancelled', 'completed']) {
    assert.equal(handoverAction(status, start, end, open), null)
  }
})
