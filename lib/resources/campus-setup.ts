import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { Json } from '@/lib/supabase/database.types'

export interface Lab {
  institution_id: string
  resource_id: string
  lab: string
  department: string
  methods: string
  samples: string
  precision_note: string
}
export interface CampusPin {
  institution_id: string
  mark: string | null
  accent: 'orange' | 'blue' | 'rose' | 'teal'
  latitude: number | null
  longitude: number | null
}
export interface Setup {
  roster_count: number
  renewals: { email: string; academic_year: number | null; valid_until: string }[]
  invites: { id: string; email: string; kind: string; expires_at: string }[]
}

export async function campusSetup<T>(action: string, input: Json) {
  const client = await createClient()
  // The new RPC has the same argument and return types as campus_access.
  const { data, error } = await client.rpc('campus_setup' as 'campus_access', {
    p_action: action, p_data: input,
  })
  if (error || data == null) return null
  return data as unknown as T
}

export function publicLabs(campus?: string) {
  return campusSetup<{ profiles: CampusPin[]; labs: Lab[] }>('public', { institution_id: campus })
}
