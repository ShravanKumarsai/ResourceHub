import { createAdminClient } from '@/lib/notifications/admin-client'
import { parseReceipt, verifyReceipt } from '@/lib/notifications/receipt'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET
  if (!secret) return new Response(null, { status: 404 })
  const size = Number(request.headers.get('content-length'))
  if (!size || size > 65536) return new Response(null, { status: 413 })
  const body = await request.text()
  if (!verifyReceipt(secret, request.headers, body)) return new Response(null, { status: 401 })
  const event = parseReceipt(body)
  if (!event) return new Response(null, { status: 204 })
  try {
    const jobs = createAdminClient().from('notification_delivery_jobs')
    // Idempotent even on reordered webhook retries. Ignore older receipts.
    const { data, error } = await jobs.update({ provider_event: event.outcome, provider_event_at: event.at })
      .eq('channel', 'email').eq('status', 'sent').eq('provider_message_id', event.id)
      .or('provider_event_at.is.null,provider_event_at.lt.' + event.at).select('id')
    if (error) throw error
    if (!data?.length && Date.now() - Date.parse(event.at) < 120000) {
      // A fast webhook can precede the worker's commit. Ask for a retry.
      const existing = await jobs.select('id').eq('channel', 'email').eq('provider_message_id', event.id).limit(1)
      if (existing.error || !existing.data.length) return new Response(null, { status: 503 })
    }
    return new Response(null, { status: 204 })
  } catch {
    return new Response(null, { status: 503 })
  }
}
