import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'
import type { Observation } from './report'

type Delivery = {
  channel: 'email' | 'push'
  accepted: number
  delivered: number
  bounced: number
  complained: number
  failed: number
  skipped: number
  queued: number
  attempted: number
  delayed: number
  oldest: number | null
}
type GovernanceFunctions = {
  institution_observations: {
    Args: { p_institution: string; p_from: string; p_until: string }
    Returns: { assets: Observation[]; delivery: Delivery[] }
  }
  set_campus_access: {
    Args: { p_institution: string; p_require_mfa: boolean; p_email: string; p_days: number | null }
    Returns: undefined
  }
}

export function governance(client: SupabaseClient<Database>) {
  return client as unknown as SupabaseClient<{ public: Database['public'] & { Functions: GovernanceFunctions } }>
}
