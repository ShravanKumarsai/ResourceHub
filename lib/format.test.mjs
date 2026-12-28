import assert from 'node:assert/strict'
import test from 'node:test'
import { formatINR, formatPrice, indiaDate, indiaTime, formatDateTime, formatDate } from './format.ts'

test('IST day and month boundaries are independent of device time', () => {
  assert.equal(indiaDate('2026-12-31T18:29:59Z'), '2026-12-31')
  assert.equal(indiaDate('2026-12-31T18:30:00Z'), '2027-01-01')
  assert.equal(indiaTime('2026-12-31T18:30:00Z'), '00:00')
  assert.equal(formatDate('2027-01-01'), '1 Jan 2027')
  assert.equal(formatDateTime('2026-12-31T18:30:00Z'), '1 Jan, 00:00 IST')
})

test('INR uses Indian grouping and rounds estimates to paise', () => {
  assert.equal(formatINR(1234567.895), '₹12,34,567.9')
  assert.equal(formatPrice(125.25), '₹125.25 / hour')
  assert.equal(formatPrice(0), 'No charge')
})

test('shared date formatters preserve requested fields across repeated calls', () => {
  const instant = '2026-12-31T18:30:00Z'
  assert.equal(formatDate(instant, { weekday: true }), 'Fri, 1 Jan 2027')
  assert.equal(formatDate(instant, { year: false }), '1 Jan')
  assert.equal(formatDate(instant, { weekday: true, year: false }), 'Fri 1 Jan')
  assert.equal(formatDate(instant), '1 Jan 2027')
  assert.equal(formatDateTime(''), 'Invalid Date')
})
