import assert from 'node:assert/strict'
import test from 'node:test'
import { dayAfter, formatPeriod, scheduleDay } from './schedule.ts'

test('calendar navigation uses lab dates across leap days, year boundaries and DST', () => {
  assert.equal(dayAfter('2028-02-22', 7), '2028-02-29')
  assert.equal(dayAfter('2027-01-03', -7), '2026-12-27')
  assert.equal(dayAfter('2027-03-13', 7), '2027-03-20')
})

test('schedule shows the exact lab time, even at a non-hour offset', () => {
  assert.equal(formatPeriod({ start: '2027-03-03T04:45Z', end: '2027-03-03T06:30Z' }, 'Asia/Kolkata'), '10:15–12:00')
})

test('an overnight booking ends at the first day boundary and resumes at midnight', () => {
  assert.equal(formatPeriod({ start: '2027-03-03T22:15Z', end: '2027-03-04T00:00Z' }, 'UTC'), '22:15–24:00')
  assert.equal(formatPeriod({ start: '2027-03-04T00:00Z', end: '2027-03-04T02:00Z' }, 'UTC'), '00:00–02:00')
})

test('streamed day labels are stable across time zones and ICU versions', () => {
  assert.equal(scheduleDay('2026-12-23'), 'Wed 23 Dec')
  assert.equal(scheduleDay('2026-09-01'), 'Tue 1 Sep')
})

import {fittingWindows} from './schedule.ts'
test('weekly choices respect each step, duration and intervening closures', () => {
  const period = (state,start,end,step=30) => ({state,start:'2027-04-01T'+start+'Z',end:'2027-04-01T'+end+'Z',step})
  const week = [{day:'2027-04-01',periods:[
    period('Open','04:00','05:00'), period('Held','05:00','05:30'),period('Open','05:30','06:30'),
    period('Open','07:00','09:00',60),period('Open','10:00','11:30',15),
  ]}]
  assert.deepEqual(fittingWindows(week,90,2), [{day:'2027-04-01',start:'2027-04-01T10:00Z',end:'2027-04-01T11:30:00.000Z'}])
  assert.equal(fittingWindows(week,120,1).length,0)
  assert.equal(fittingWindows(week,120,2).length,1)
})
