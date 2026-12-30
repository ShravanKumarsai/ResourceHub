import { createHmac, timingSafeEqual } from 'node:crypto'

// Resend uses Svix signatures over the original payload. Parse only after checking it.
export function verifyReceipt(secret: string, headers: Headers, body: string, now = Date.now()) {
  const id = headers.get('svix-id')
  const timestamp = headers.get('svix-timestamp')
  const signatures = headers.get('svix-signature')
  if (!secret.startsWith('whsec_') || !id || !timestamp || !signatures || !/^\d{10}$/.test(timestamp)
    || Math.abs(now / 1000 - Number(timestamp)) > 300) return false
  const key = Buffer.from(secret.slice(6), 'base64')
  if (key.length < 16) return false
  const expected = createHmac('sha256', key).update([id, timestamp, body].join('.')).digest()
  return signatures.split(' ').some(signature => {
    if (!signature.startsWith('v1,')) return false
    const bytes = Buffer.from(signature.slice(3), 'base64')
    return bytes.length === expected.length && timingSafeEqual(bytes, expected)
  })
}

export function parseReceipt(body: string) {
  try {
    const event = JSON.parse(body)
    const id = event.data?.email_id
    if (typeof id !== 'string' || !/^[a-fA-F\d-]{36}$/.test(id) ||
        !['email.bounced', 'email.delivered', 'email.complained'].includes(event.type)) return null
    return { id, outcome: String(event.type).slice(6), at: new Date(event.created_at).toISOString() }
  } catch {
    return null
  }
}
