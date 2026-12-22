import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { getOptionalSupabaseConfig } from '@/lib/supabase/config'
import { createClient } from '@/lib/supabase/server'

export function isMissingAuthSession(error: unknown) {
  if (typeof error !== 'object' || error === null) return false

  const authError = error as { name?: unknown; code?: unknown; message?: unknown }
  return (
    authError.name === 'AuthSessionMissingError' ||
    authError.code === 'session_not_found' ||
    authError.code === 'session_expired' ||
    authError.code === 'refresh_token_not_found' ||
    authError.code === 'bad_jwt' ||
    (typeof authError.message === 'string' && /auth session missing/i.test(authError.message))
  )
}

// React's cache is request-scoped, never shared across users.
export const requireAuthenticatedUser = cache(async () => {
  if (!getOptionalSupabaseConfig()) redirect('/login')
  const supabase = await createClient()
  const { data, error } = await supabase.auth.getUser().catch((error: unknown) => {
    if (isMissingAuthSession(error)) redirect('/login')
    throw error
  })

  if (error && !isMissingAuthSession(error)) throw error
  if (error || !data.user) redirect('/login')
  return { supabase, user: data.user }
})
