import test from 'node:test'
import assert from 'node:assert/strict'
import { readRoster, rosterHeader, reviewStage } from './model.ts'

test('the home campus endorses visits before host review and only hosts revoke', () => {
  const visit = { institution_id: 'host', home_id: 'home', status: 'pending', kind: 'visit' }
  assert.equal(reviewStage(visit, 'host'), null)
  assert.equal(reviewStage(visit, 'other'), null)
  assert.equal(reviewStage(visit, 'home'), 'endorse')
  assert.equal(reviewStage({ ...visit, status: 'endorsed' }, 'host'), 'approve')
  assert.equal(reviewStage({ ...visit, status: 'endorsed' }, 'home'), null)
  assert.equal(reviewStage({ ...visit, status: 'approved' }, 'host'), 'revoke')
  assert.equal(reviewStage({ ...visit, status: 'approved' }, 'home'), null)
  for (const kind of ['student', 'researcher']) {
    assert.equal(reviewStage({ ...visit, kind }, 'host'), 'approve')
    assert.equal(reviewStage({ ...visit, kind, status: 'withdrawn' }, 'host'), null)
  }
})

const date = '2026-01-01'
const student = 'A@Example.org,001,"Design, ""Arts""",2026-12-31'
const csv = '\uFEFF' + rosterHeader + '\r\n'
test('roster supports UTF-8 BOM and spreadsheet quoting, preserving leading zeros', () => {
  assert.deepEqual(readRoster(csv + student, date), [
    { email: 'a@example.org', student_id: '001', department: 'Design, "Arts"', valid_until: '2026-12-31' },
  ])
})
test('a malformed, expired or duplicate row invalidates the entire import', () => {
  for (const bad of [
    'B@example.org,001,Math,2026-10-31',
    'a@example.org,002,Math,2026-12-31',
    'B@example.org,,Math,2026-01-01',
    'B@example.org,002,Math,2026-02-30',
    'B@example.org,002,Math,2025-12-31',
    'B@example.org,002,"Math,2026-01-01',
    'B@example.org,002,Math,2026-01-01,admin',
  ]) assert.throws(() => readRoster(csv + student + '\n' + bad, date))
  assert.throws(() => readRoster(csv + (student + '\n').repeat(501), date), /500/)
  assert.throws(() => readRoster(csv + 'x'.repeat(262144), date), /256 KB/)
})

test('study years remain optional and import reports include each problem', () => {
  const header = rosterHeader + ',academic_year\n'
  assert.equal(readRoster(header + student + ',3', date)[0].academic_year, 3)
  assert.throws(() => readRoster(header + student + ',0\n' + student + ',13', date), /2 invalid entries/)
  assert.throws(() => readRoster(csv + student + '\n' + student, date), /already used by student 1/)
})
