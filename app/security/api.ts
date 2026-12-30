import 'server-only'
import { requireAuthenticatedUser } from '@/lib/auth/server'

type SafetyClient = {
  rpc(name: 'safety_center', params: { p_action: string; p_data: Record<string, string | boolean> }): Promise<{
    data: unknown
    error: { code: string; message: string } | null
  }>
}

export async function safetyCenter<T>(action: string, values: Record<string, string | boolean> = {}) {
  const { supabase } = await requireAuthenticatedUser()
  const client = supabase as unknown as SafetyClient
  const { data, error } = await client.rpc('safety_center', { p_action: action, p_data: values })
  return { data: data as T | null, error }
}
