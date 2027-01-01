import 'server-only'
import { requireAuthenticatedUser } from '@/lib/auth/server'

export async function notebook<T>(action: 'due' | 'complete' | 'list' | 'add', values: Record<string,string> = {}) {
  const {supabase} = await requireAuthenticatedUser()
  const client = supabase as unknown as {rpc(name:'project_notebook', params: {p_action:string; p_data:Record<string,string>}):Promise<{
    data: T | null; error: {code:string; message:string} | null
  }>}
  return client.rpc('project_notebook', { p_action:action, p_data:values })
}
