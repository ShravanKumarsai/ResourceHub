import test from 'node:test'
import assert from 'node:assert/strict'
import { isPublishableKey } from './public-key.mjs'

test('the browser key configuration accepts publishable keys and legacy anon keys only', () => {
  const legacy = (role) => `header.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.signature`
  assert.equal(isPublishableKey('sb_publishable_test_key'), true)
  assert.equal(isPublishableKey(legacy('anon')), true)
  for (const value of [undefined, '', 'sb_secret_test', 'header.bad.token', legacy('authenticated'), legacy('service_role')]) {
    assert.equal(isPublishableKey(value), false)
  }
})
