import type { SupabaseClient, User } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'
import { isUuid } from '@/lib/auth/access'
import { logSupabaseError } from '@/lib/supabase/dev-error'

// Email confirmation and immediate sign-in share the same RLS-scoped writes.
// Metadata only supplies an application. Grants always require admin review.
export async function completeRegistration(
  supabase: SupabaseClient<Database>,
  user: User,
  legacyParams?: URLSearchParams,
) {
  const metadata = user.user_metadata
  const institutionId = metadata.institution_id ?? legacyParams?.get('institution_id')
  const requestedRole = metadata.requested_role ?? legacyParams?.get('requested_role')
  if (!institutionId && !requestedRole) return '/auth/status'
  if (!isUuid(institutionId)) return '/auth/status?setup_error=institution'
  if (requestedRole !== 'student' && requestedRole !== 'resource_owner') {
    return '/auth/status?setup_error=request_role'
  }

  const displayName = [metadata.display_name, metadata.full_name, metadata.name]
    .find((name): name is string => typeof name === 'string' && Boolean(name.trim()))
    ?.trim()
  if (displayName) {
    // The auth.users trigger owns profile creation. Users only have UPDATE.
    const { data: profile, error } = await supabase
      .from('profiles')
      .update({ display_name: Array.from(displayName).slice(0, 120).join('') })
      .eq('id', user.id)
      .select('id')
      .maybeSingle()
    if (error) logSupabaseError('Saving registration profile failed', error)
    if (error || !profile) return '/auth/status?setup_error=profile'
  }

  const { error } = await supabase.from('institution_memberships').insert({
    institution_id: institutionId,
    user_id: user.id,
    requested_role: requestedRole,
  })
  if (error) {
    if (error.code === '23505') return '/auth/status'
    logSupabaseError('Requesting institution membership failed', error)
    return '/auth/status?setup_error=membership'
  }
  return '/auth/status?setup=requested'
}
