import { recordSignal } from '@/lib/notifications/ops-signal'
import { verifyScanner } from '@/lib/notifications/scan-identity'
import { createAdminClient } from '@/lib/notifications/admin-client'

export const runtime = 'nodejs'
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
const reject = (status: number) => new Response(null, { status, headers })
const partSize = 3 * 1024 * 1024
type Item = { id: string; generation: string; path: string }

export async function POST(request: Request) {
  if (process.env.VERCEL_ENV !== 'production') return reject(404)
  if (!await verifyScanner(request.headers.get('authorization'))) return reject(401)
  const size = Number(request.headers.get('content-length'))
  if (!Number.isInteger(size) || size <= 0 || size > 1024) return reject(413)
  const input = await request.json().catch(() => null)
  if (!['pending', 'download', 'verdict', 'complete'].includes(input?.action)) return reject(400)

  try {
    if (input.action === 'complete') {
      if (!await recordSignal('scanner_complete')) return reject(503)
      return Response.json({ recorded: true }, { headers })
    }
    const admin = createAdminClient()
    const queue = await admin.rpc('scan_evidence', { p_action: 'pending', p_data: {} })
    if (queue.error || !Array.isArray(queue.data)) return reject(503)
    const pending = queue.data as Item[]
    if (input.action === 'pending') {
      return Response.json({ items: pending.map(({ id, generation }) => ({ id, generation })) }, { headers })
    }

    // Resolve the path in the trusted service. Never accept a client-supplied Storage path.
    const item = pending.find(row => row.id === input.id && row.generation === input.generation)
    if (!item) return reject(409)
    if (input.action === 'verdict') {
      if (typeof input.clean !== 'boolean') return reject(400)
      const result = await admin.rpc('scan_evidence', {
        p_action: 'verdict', p_data: { id: item.id, generation: item.generation, clean: input.clean },
      })
      if (result.error) return reject(503)
      if (result.data !== true) return reject(409)
      return Response.json({ recorded: true }, { headers })
    }

    if (![0, 1].includes(input.part)) return reject(400)
    const file = await admin.storage.from('access-evidence').download(item.path)
    if (file.error || !file.data) return reject(503)
    if (file.data.size > 5 * 1024 * 1024) return reject(413)
    const offset = input.part * partSize
    if (offset > file.data.size) return reject(416)
    return new Response(file.data.slice(offset, offset + partSize), {
      headers: { ...headers, 'Content-Type': 'application/pdf', 'X-Evidence-Size': String(file.data.size) },
    })
  } catch {
    return reject(503)
  }
}
