import test from 'node:test'
import assert from 'node:assert/strict'
import { distanceKm, researchMatch } from './research.ts'

const source = { title: 'SEM', methods: 'Electron microscopy', samples: 'powder and film', precision: '10 nm', overview: 'Delhi' }
const empty = { q: '', method: '', sample: '', precision: '' }

test('matches a related method and explains its source while respecting lab constraints', () => {
  const match = researchMatch({ ...empty, q: 'I need surface imaging', sample: 'Powder', precision: '10 nm' }, source)
  assert.match(match.reason, /Related method/)
  assert.equal(researchMatch({ ...empty, sample: 'liquid' }, source), null)
  assert.equal(researchMatch({ ...empty, precision: '50 nm' }, source), null)
  assert.equal(researchMatch({ ...empty, method: 'Raman' }, source), null)
  assert.equal(researchMatch({ ...empty, q: 'surface unrelated' }, source), null)
  assert.ok(researchMatch({ ...empty, q: 'SEM' }, source).score > researchMatch({ ...empty, q: 'imaging' }, source).score)
})

test('distance uses published coordinates, including zero and antimeridian crossings', () => {
  const a = { latitude: 0, longitude: 179.5 }
  assert.equal(distanceKm(a, a), 0)
  assert.equal(distanceKm(a, { latitude: null, longitude: null }), null)
  assert.equal(distanceKm(undefined, a), null)
  assert.equal(Math.round(distanceKm(a, { latitude: 0, longitude: -179.5 })), 111)
})
