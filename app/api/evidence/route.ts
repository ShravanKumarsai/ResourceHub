import { createClient } from '@/lib/supabase/server'
import { readValidatedObject } from '@/lib/uploads/server'

export const dynamic = 'force-dynamic'

const headers = {
  'Cache-Control': 'private, no-store',
  'Content-Security-Policy': "default-src 'none'; sandbox",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex',
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const kind = params.get('kind')
  const id = params.get('report')
  const index = params.get('index')
  const unavailable = () => new Response('Attachment unavailable. Refresh the report or sign in again.', { status: 404, headers })
  if ((kind !== 'handover' && kind !== 'incident') || !id || !/^[a-f\d-]{36}$/.test(id) ||
      !index || !/^[0-7]$/.test(index)) return unavailable()
  try {
    const client = await createClient()
    const { data: { user } } = await client.auth.getUser()
    if (!user) return unavailable()
    const { data: report } = await client.from(kind === 'handover' ? 'condition_reports' : 'incidents')
      .select('evidence_paths').eq('id', id).maybeSingle()
    const path = report?.evidence_paths[Number(index)]
    if (!path) return unavailable()
    const file = await readValidatedObject(client, kind === 'handover' ? 'handover-evidence' : 'incident-evidence', path)
    // Audit IDs only. Do not log filenames, descriptions or signed URLs.
    console.info('evidence_download', { kind, report: id, index, actor: user.id })
    return new Response(file, { headers: {
      ...headers, 'Content-Type':'application/octet-stream',
      'Content-Disposition':`attachment; filename="${kind}-evidence-${Number(index)+1}.${path.split('.').at(-1)}"`,
    } })
  } catch {
    return unavailable()
  }
}
