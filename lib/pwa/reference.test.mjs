import { test } from 'node:test'
import assert from 'node:assert/strict'
import { saveReference, unlockReference, removeReference } from '../../public/offline-reference-v1.js'

test('local booking reference is encrypted and authenticated', async () => {
  const store = new Map()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    setItem: (k,v) => store.set(k,v), getItem: k => store.get(k), removeItem: k => store.delete(k),
  } })
  await saveReference('my test passphrase', { id: 'my booking', purpose: 'private' }, 'instrument')
  assert.doesNotMatch([...store.values()][0], /instrument|my booking|private/)
  await assert.rejects(unlockReference('other passphrase'))
  assert.match(await unlockReference('my test passphrase'), /my booking/)
  removeReference()
  assert.equal(store.size, 0)
})
