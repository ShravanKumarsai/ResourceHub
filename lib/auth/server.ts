import 'server-only'
import { headers } from 'next/headers'
import { returnPath } from './return-path'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { getOptionalSupabaseConfig } from '@/lib/supabase/config'
import { withResource } from '@/lib/auth/access'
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
export const getVerifiedViewer = cache(async () => {
  const supabase = await createClient()
  try {
    const { data, error } = await supabase.auth.getUser()
    if (error) throw error
    return { supabase, user: data.user }
  } catch (error) {
    if (isMissingAuthSession(error)) return { supabase, user: null }
    throw error
  }
})

async function continueAt(path: string) {
  const destination = returnPath((await headers()).get('x-rh-return'))
  return destination ? path + '?next=' + encodeURIComponent(destination) : path
}

export const requireFirstFactor = cache(async () => {
  if (!getOptionalSupabaseConfig()) redirect('/login')
  const { supabase, user } = await getVerifiedViewer()
  if (!user) redirect(await continueAt('/login'))
  return { supabase, user }
})

// Require a verified second factor for protected workspace pages and actions.
// This is an application guard. Direct database access still follows Supabase RLS.
export const requireAuthenticatedUser = cache(async (purpose?: 'reset' | 'workspace', resource?: string) => {
  const session = await requireFirstFactor()
  const { user, supabase } = session
  if (user.factors?.some(factor => factor.factor_type === 'totp' && factor.status === 'verified')) {
    const { data, error } = await supabase.auth.getClaims()
    if (error || !data || data.claims.sub !== user.id) redirect('/login')
    if (data.claims.aal !== 'aal2') {
      if (purpose === 'reset') redirect('/auth/verify?reset=1')
      redirect(resource ? withResource('/auth/verify', resource) : await continueAt('/auth/verify'))
    }
  }
  return session
})
