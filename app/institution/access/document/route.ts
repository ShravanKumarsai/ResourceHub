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
  if (permission.error || permission.data !== true) {
    return new Response('Evidence is awaiting a safety check or cannot be released. Return to the application and try again later.', {status: 423, headers})
  }
  const { data, error } = await context.supabase.storage.from('access-evidence')
    .createSignedUrl(app.document_path, 60, { download: 'application-evidence.pdf' })
  if (error || !data?.signedUrl) return unavailable()
  return new Response(null, { status: 303, headers: { ...headers, Location: data.signedUrl } })
}
