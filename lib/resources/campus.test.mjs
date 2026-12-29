import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applicationOptions, directoryResults, parseRate, websiteUrl, withinAccessDates } from './campus.ts'

test('directory matches across city, name and departments and scopes policies to the right campus', () => {
  const data = {
    institutions: [
      { id: 'a', name: 'A University', city: 'Chennai', departments: ['Chemical Engineering'] },
      { id: 'b', name: 'B University', city: 'Bengaluru', departments: [] },
      { id: 'c', name: 'C College', city: null, departments: [] },
    ],
    policies: [
      { institution_id: 'a', mode: 'external' },
      { institution_id: 'b', mode: 'partners' },
      { institution_id: 'c', mode: 'restricted' },
    ],
  }
  const ids = (q, audience) => directoryResults(data, q, audience).map(result => result.campus.id)
  assert.deepEqual(ids('engineering   CHENNAI', ''), ['a'])
  assert.deepEqual(ids('university', 'visit'), ['a', 'b'])
  assert.deepEqual(ids('', 'researcher'), ['a', 'c'])
  assert.deepEqual(ids('Bengaluru', 'researcher'), [])
  assert.deepEqual(applicationOptions('department'), { student: true, researcher: false, visit: false })
  assert.deepEqual(applicationOptions('internal'), { student: true, researcher: false, visit: false })
  assert.deepEqual(applicationOptions('restricted'), { student: false, researcher: true, visit: false })
})

test('university websites accept only HTTPS URLs without embedded credentials', () => {
  assert.equal(websiteUrl('https://example.ac.in'), 'https://example.ac.in/')
  for (const bad of [null, 'invalid', '//example.ac.in', 'http://example.ac.in', 'javascript:void(0)', 'https://name@example.ac.in']) {
    assert.equal(websiteUrl(bad), null)
  }
})

test('hourly INR rates distinguish blank defaults from a free override', () => {
  assert.equal(parseRate(null), null)
  assert.equal(parseRate(''), null)
  assert.equal(parseRate('0'), 0)
  assert.equal(parseRate('99.99'), 99.99)
  assert.equal(parseRate('99999999.99'), 99999999.99)
  for (const invalid of ['-1', '0.991', '100000000', 'NaN', '1e5', 'Infinity', ' ']) {
    assert.equal(Number.isNaN(parseRate(invalid)), true)
  }
})

test('a session must fit its grant, including the final midnight in IST', () => {
  const dates = { valid_from: '2028-03-01', valid_until: '2028-03-02' }
  const session = { start: '2028-02-29T18:30:00Z', end: '2028-03-02T18:30:00Z' }
  assert.equal(withinAccessDates(session, dates), true)
  assert.equal(withinAccessDates({ ...session, start: '2028-02-29T18:29:00Z' }, dates), false)
  assert.equal(withinAccessDates({ ...session, end: '2028-03-02T18:31:00Z' }, dates), false)
  assert.equal(withinAccessDates(session, { valid_from: null, valid_until: null }), true)
})
