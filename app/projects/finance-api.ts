import 'server-only'
import { requireAuthenticatedUser } from '@/lib/auth/server'

type FinanceClient = {
  rpc(name: 'project_finance', params: { p_action: string; p_data: Record<string, string> }): Promise<{
    data: unknown
    error: { code: string; message: string } | null
  }>
}

export async function finance<T>(action: string, data: Record<string, string> = {}) {
  const { supabase } = await requireAuthenticatedUser()
  const client = supabase as unknown as FinanceClient
  const result = await client.rpc('project_finance', { p_action: action, p_data: data })
  return { data: result.data as T | null, error: result.error }
}
