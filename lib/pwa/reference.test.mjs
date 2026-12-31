import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { readSettings, saveSettings } from './preferences.ts'
import { saveReference, unlockReference } from '../../public/offline-reference-v1.js'

test('reader settings are independent and ignore unknown cookie flags', () => {
  for (let flags = 0; flags < 16; flags++) {
    const settings = { large: !!(flags & 1), quiet: !!(flags & 2), dataSaver: !!(flags & 4), hindi: !!(flags & 8) }
    assert.deepEqual(readSettings('nonsense.' + saveSettings(settings)), settings)
  }
})

test('offline copy is minimal, device-local, passphrase-protected and resistant to tampering', async t => {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else delete globalThis.localStorage
  })
  let record
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    setItem(key, value) { assert.equal(key, 'rh.reference.v1'); record = value },
    getItem() { return record },
  } })
  const phrase = 'local fixture passphrase'
  const booking = { id: 'unique-booking-id', date: '2030-02-01', start: '10:00', end: '11:00' }
  await assert.rejects(unlockReference(phrase))
  await assert.rejects(saveReference('too short', booking, 'Lab'))
  await saveReference(phrase, { ...booking, purpose: 'private statement', requesterEmail: 'test@example.test' }, 'Lab room')
  assert.doesNotMatch(record, /unique-booking-id|Lab room|test@example|private statement|fixture passphrase/)
  const { saved, ...copy } = await unlockReference(phrase)
  assert.ok(saved > 0)
  assert.deepEqual(copy, { ...booking, resource: 'Lab room' })
  await assert.rejects(unlockReference('not the right passphrase'))
  const encrypted = JSON.parse(record)
  encrypted[2] = (encrypted[2][0] === 'A' ? 'B' : 'A') + encrypted[2].slice(1)
  record = JSON.stringify(encrypted)
  await assert.rejects(unlockReference(phrase))
})
