import test from 'node:test'
import assert from 'node:assert/strict'
import { recommend, distanceKm, coordinates } from './research.ts'

test('a research question suggests relevant methods and explains why', () => {
  const q = 'How can I analyse a metal sample surface?'
  const sem = recommend(q, 'SEM', 'metal, ceramic')
  assert.deepEqual(sem.reasons, ['Surface imaging', 'metal'])
  assert.ok(sem.score > recommend(q, 'Metal rack', '').score)
  assert.equal(recommend(q, 'Assembly room', '').score, 0)
  assert.equal(recommend('Where can I present my seminar?', 'Auditorium', '').score, 4)
})
test('campus distance requires published coordinates and uses great-circle distances', () => {
  const origin = coordinates({ latitude: 0, longitude: 0 })
  assert.equal(distanceKm(origin, origin), 0)
  assert.equal(distanceKm(origin, { latitude: 1, longitude: 0 }), 111)
  assert.equal(distanceKm(origin, coordinates({ latitude: null, longitude: null })), null)
})
