import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('../../public/service-worker.js', import.meta.url), 'utf8')
const origin = 'https://campus.example'

function worker(fetch) {
  const listeners = {}
  const self = {
    location: { origin },
    addEventListener(name, listener) { listeners[name] = listener },
  }
  runInNewContext(source, { fetch, self, URL, Response })
  return (path, options = {}) => {
    let result
    listeners.fetch({
      request: { url: new URL(path, origin).href, method: 'GET', mode: 'navigate', ...options },
      respondWith(response) { result = response },
    })
    return result
  }
}

test('offline fallback is generic and never persisted', async () => {
  const visit = worker(async () => { throw new TypeError('offline') })
  const result = await visit('/student/profile?private-parameter')
  assert.equal(result.status, 503)
  assert.equal(result.headers.get('Cache-Control'), 'no-store')
  const html = await result.text()
  assert.doesNotMatch(html, /private-parameter|student\/profile/)
  assert.match(html, /href="\/hi"/)
  assert.match(html, /href="\/lite"/)
})

test('worker does not intercept form submits, auth callbacks, APIs, data requests or other origins', () => {
  const visit = worker(() => assert.fail('unexpected network attempt'))
  assert.equal(visit('/student/bookings', { method: 'POST' }), undefined)
  assert.equal(visit('/auth/callback?code=token'), undefined)
  assert.equal(visit('/api/notifications/open'), undefined)
  assert.equal(visit('/student/dashboard', { mode: 'cors' }), undefined)
  assert.equal(visit('https://other.example/'), undefined)
})

test('worker preserves the original response, including denial of access', async () => {
  const denied = new Response('Denied', { status: 403 })
  assert.equal(await worker(async () => denied)('/institution/dashboard'), denied)
})

test('offline reader has no booking information until the user unlocks a local copy', async () => {
  const visit = worker(async () => { throw new TypeError('offline') })
  const response = await visit('/offline?private-value')
  assert.equal(response.headers.get('Cache-Control'), 'no-store')
  assert.match(response.headers.get('Content-Security-Policy'), /form-action 'none'/)
  const html = await response.text()
  assert.match(html, /offline-reference-v1.js/)
  assert.match(html, /Unlock reference/)
  assert.doesNotMatch(html, /private-value/)
})
