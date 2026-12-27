import assert from 'node:assert/strict'
import test from 'node:test'
import { reportBuilder, reportWindow, reportCsv } from './report.ts'

test('report ranges include today and begin at IST midnight', () => {
  const now = new Date('2026-01-03T01:00:00.000Z')
  assert.equal(reportWindow('7', now).from, '2025-12-27T18:30:00.000Z')
  assert.equal(reportWindow('90', now).days, 90)
  assert.equal(reportWindow('900', now).days, 30)
  assert.equal(reportWindow(null, now).until, now.toISOString())
})

test('only approved, in-use or completed bookings contribute to hours', () => {
  const builder = reportBuilder()
  for (const status of ['approved', 'in_use', 'completed', 'cancelled', 'pending', 'rejected']) {
    builder.booking({
      resource_id: status, resources: null, status,
      starts_at: '2026-01-03T01:00:00Z', ends_at: '2026-01-03T01:30:00Z',
    })
  }
  builder.incident({ resource_id: 'private', resources: null, status: 'resolved' })
  builder.incident({ resource_id: 'private2', resources: null, status: 'investigating' })
  const { total, rows } = builder.summary()
  assert.deepEqual(total, { bookings: 6, completed: 1, cancelled: 1, hours: 1.5, incidents: 2, unresolved: 1 })
  assert.equal(rows.length, 1)
  assert.equal(rows[0].name, 'Restricted resources')
})

test('CSV quotes delimiters, neutralizes spreadsheet formulas and excludes private fields', () => {
  const builder = reportBuilder()
  builder.incident({
    resource_id: 'private-id', status: 'open', resources: { name: '\t=SUM(1,2)', location: 'A, "B"\nArea' },
    notes: 'secret',
  })
  const csv = reportCsv(reportWindow('7'), builder.summary().rows)
  assert.ok(csv.includes('"\'=SUM(1,2)","A, ""B"" Area"'))
  assert.equal(csv.trim().split('\r\n').length, 2)
  assert.doesNotMatch(csv, /private-id|secret/)
})

test('overlapping reservations clip to the period and actual use remains independent', () => {
  const window = reportWindow('7',new Date('2026-01-03T01:00:00Z'))
  const builder = reportBuilder(window)
  const asset = { resource_id:'private-id', resources:{name:'Scope',location:'Lab'}, status:'approved' }
  builder.booking({...asset, starts_at:'2025-12-27T17:30Z', ends_at:'2025-12-27T19:30Z'})
  builder.booking({...asset, starts_at:'2026-01-03T00:30Z', ends_at:'2026-01-03T03:30Z'})
  builder.booking({...asset, starts_at:'2026-01-03T01:00Z', ends_at:'2026-01-03T03:30Z'})
  builder.observe({id:asset.resource_id,...asset.resources,actual:0.25,repairs:1,service:3,occupied:0.25,uncollected:1})
  const {total,rows} = builder.summary()
  assert.equal(total.bookings,2)
  assert.equal(total.hours,1.5)
  assert.equal(rows.length,1)
  assert.equal(rows[0].metrics.actual,0.25)
  assert.doesNotMatch(reportCsv(window, rows), /private-id/)
})
