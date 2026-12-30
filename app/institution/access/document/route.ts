import { createAdminClient } from '@/lib/notifications/admin-client'
import { isUuid } from '@/lib/auth/access'
import { accessContext, adminData } from '../context'

export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' }
  const unavailable = () => new Response('This document is unavailable.', { status: 404, headers })
  const id = new URL(request.url).searchParams.get('application')
  const context = await accessContext()
  if (!context || !isUuid(id)) return unavailable()
  const app = (await adminData(context, 'requests', 1, id))?.applications.find(entry => entry.id === id)
  if (!app?.document_path?.startsWith(app.user_id + '/')) return unavailable()
  const permission = await context.supabase.rpc('pilot_admin', {
    p_action: 'document', p_data: { campus: context.institution.id, id },
  })
  if (permission.error || permission.data !== app.document_path) {
    return new Response('Evidence is awaiting a safety check or cannot be released. Return to the application and try again later.', {status: 423, headers})
  }
  // Sign only the exact object authorized by the user-scoped RPC. Browser
  // credentials never receive general reviewer access to the private bucket.
  const path = permission.data
  if (!/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.pdf$/.test(path)) return unavailable()
  try {
    const { data, error } = await createAdminClient().storage.from('access-evidence')
      .createSignedUrl(path, 60, { download: 'application-evidence.pdf' })
    if (error || !data?.signedUrl) return unavailable()
    return new Response(null, { status: 303, headers: { ...headers, Location: data.signedUrl } })
  } catch {
    return new Response('Document signing is temporarily unavailable.', { status: 503, headers })
  }
}
