import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readDrafts, CSV_HEADER } from './draft-csv.ts'

const header = CSV_HEADER + '\r\n'
const sample = 'Scope,Lab,B1,Optical microscope for research'

test('CSV import handles UTF-8 BOM, escaped quotes, commas and multiline descriptions', () => {
  assert.deepEqual(readDrafts('\uFEFF' + header + '"Scope ""B""",Lab,"Room 1, B1","Optical microscope\r\nfor research"\r\n'), [
    { name: 'Scope "B"', category: 'Lab', location: 'Room 1, B1', description: 'Optical microscope\nfor research' },
  ])
})

test('invalid rows, extra columns and duplicate assets block the whole preview', () => {
  for (const input of [header, header + 'A,B,C', header + sample + ',extra', header + 'A,B,C,"missing', header + sample + '\n' + sample.toLowerCase(), 'name\nabc']) {
    assert.throws(() => readDrafts(input))
  }
})

test('CSV import caps rows and bytes before saving', () => {
  const list = Array.from({ length: 11 }, (_, i) => i + sample)
  assert.throws(() => readDrafts(header + list.join('\n')))
  assert.throws(() => readDrafts('界'.repeat(22000)))
  assert.equal(readDrafts(header + list.slice(0,10).join('\n')).length, 10)
})
