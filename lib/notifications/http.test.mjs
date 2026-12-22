import assert from 'node:assert/strict'
import test from 'node:test'
import { isSameOriginMutation, readJsonBody } from './http.ts'
import { isPushEndpoint, isValidSubscription } from './push-subscription.ts'

const origin = 'https://hub.example'
const request = (headers = {}, body = '{}') => new Request(`${origin}/api/notifications/preferences`, {
  method: 'PATCH',
  headers: { host: 'hub.example', origin, 'content-type': 'application/json', ...headers },
  body,
  duplex: 'half',
})

test('checks full browser origin and excludes untrusted forwarded hosts', () => {
  assert.equal(isSameOriginMutation(request()), true)
  assert.equal(isSameOriginMutation(request({ 'sec-fetch-site': 'same-origin' })), true)
  for (const headers of [
    { origin: 'http://hub.example' },
    { origin: 'https://hub.example:8000' },
    { origin: 'null' },
    { origin: 'https://other.example', 'x-forwarded-host': 'other.example' },
    { 'sec-fetch-site': 'cross-site' },
    { 'sec-fetch-site': 'same-site' },
  ]) assert.equal(isSameOriginMutation(request(headers)), false)
})

test('only reads UTF-8 JSON within the per-route byte limit', async () => {
  assert.deepEqual(await readJsonBody(request({ 'content-type': 'application/json; charset=utf-8' })), {})
  assert.equal(await readJsonBody(request({ 'content-type': 'text/plain' })), null)
  assert.equal(await readJsonBody(request({ 'content-length': '3000' }), 1024), null)
  assert.equal(await readJsonBody(request({}, new Uint8Array([34, 255, 34]))), null)
  assert.equal(await readJsonBody(request({}, '"é"'), 3), null)
  assert.equal(await readJsonBody(request({}, '"é"'), 4), 'é')
  assert.equal(await readJsonBody(request({}, '{')), null)
})

test('stops reading chunked data as soon as the byte limit is exceeded', async () => {
  let cancelled = false
  const stream = new ReadableStream({
    pull(controller) { controller.enqueue(new Uint8Array(16)) },
    cancel() { cancelled = true },
  })
  assert.equal(await readJsonBody(request({}, stream), 20), null)
  assert.equal(cancelled, true)
})

test('restricts outbound requests to supported HTTPS push services', () => {
  for (const url of [
    'https://fcm.googleapis.com/fcm/send/example',
    'https://updates.push.services.mozilla.com/wpush/v2/example',
    'https://web.push.apple.com/example',
    'https://service.notify.windows.com/w/?token=abc',
  ]) assert.equal(isPushEndpoint(url), true)

  for (const url of [
    null,
    'http://fcm.googleapis.com/example',
    'https://fcm.googleapis.com.example.com/example',
    'https://fcm.googleapis.com:8080/example',
    'https://fcm.googleapis.com@example.com/example',
    'https://othernotify.windows.com/example',
    'https://web.push.apple.com/example#fragment',
    'https://web.push.apple.com/' + 'a'.repeat(2048),
  ]) assert.equal(isPushEndpoint(url), false)
})

test('validates Web Push key format before saving or sending', () => {
  const fields = {
    endpoint: 'https://web.push.apple.com/example',
    auth: Buffer.alloc(16).toString('base64url'),
    p256dh: Buffer.alloc(65, 4).toString('base64url'),
  }
  assert.equal(isValidSubscription(fields), true)
  assert.equal(isValidSubscription({ ...fields, auth: 'too-short' }), false)
  assert.equal(isValidSubscription({ ...fields, p256dh: 'a'.repeat(87) }), false)
})
