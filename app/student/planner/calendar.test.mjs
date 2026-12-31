import assert from 'node:assert/strict'
import test from 'node:test'
import { dateRange, dragRange, sessionEnd } from './calendar.ts'

test('planner limits today’s month to remaining dates and includes leap days', () => {
  assert.deepEqual(dateRange('Month','2028-02-14','2028-02-05'), { from: '2028-02-05', until: '2028-02-29' })
  assert.deepEqual(dateRange('Month','2028-12-17','2028-02-05'), { from: '2028-12-01', until: '2028-12-31' })
})
test('week crosses year and range drag works in either direction', () => {
  const week = dateRange('Week','2028-12-29','2028-12-29')
  assert.deepEqual(week, { from: '2028-12-29', until: '2029-01-04' })
  assert.deepEqual(dragRange(week.until,week.from), week)
  assert.deepEqual(dragRange(week.from,week.until), week)
})
test('end time respects fractional hours', () => {
  assert.equal(sessionEnd('09:45',75), '11:00')
})
