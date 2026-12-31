import 'server-only'
import { requireAuthenticatedUser } from '@/lib/auth/server'

type ImpactClient = {
  rpc(name: 'campus_impact', params: { p_campus: string | null; p_days: number }): Promise<{
    data: unknown
    error: { code: string } | null
  }>
}
export async function impact<T>(campus: string | null, days: number) {
  const { supabase } = await requireAuthenticatedUser()
  const client = supabase as unknown as ImpactClient
  const { data, error } = await client.rpc('campus_impact', { p_campus: campus, p_days: days })
  return { data: data as T | null, error }
}
