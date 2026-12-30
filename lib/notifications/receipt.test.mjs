import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { parseReceipt, verifyReceipt } from './receipt.ts'

test('checks signing key, original bytes and timestamp before accepting receipt', () => {
  const key = randomBytes(32), secret = 'whsec_' + key.toString('base64')
  const now = Date.now(), timestamp = String(Math.floor(now / 1000))
  const data = { email_id: randomUUID(), to: ['private@example.test'] }
  const body = JSON.stringify({type:'email.bounced',created_at:new Date(now),data})
  const signature = createHmac('sha256',key).update(['test',timestamp,body].join('.')).digest('base64')
  const headers = new Headers({'svix-id':'test','svix-timestamp':timestamp,'svix-signature':'v1,old v1,'+signature})
  assert.equal(verifyReceipt(secret, headers, body, now), true)
  assert.equal(verifyReceipt(secret, headers, body+' ', now), false)
  assert.equal(verifyReceipt(secret, headers, body, now+310000), false)
  assert.equal(verifyReceipt('whsec_', headers, body, now), false)
  assert.deepEqual(parseReceipt(body), {id:data.email_id, at:new Date(now).toISOString(),outcome:'bounced'})
  assert.equal(parseReceipt(body.replace('bounced','opened')), null)
})
