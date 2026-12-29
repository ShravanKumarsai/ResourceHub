import type { SupabaseClient, User } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'
import { accessHref, accessIntent } from '@/lib/auth/intent'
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
  const draft = accessIntent(metadata.application_intent)
  if (!draft && !institutionId && !requestedRole) return '/auth/status'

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

  // Student enrollment and visitor access each need a separate application.
  // Only equipment managers use the original membership request flow.
  if (draft) return accessHref('/access', draft)
  if (!isUuid(institutionId)) return '/auth/status?setup_error=institution'
  if (requestedRole === 'student') return accessHref('/access', { kind: 'student', institution: institutionId })
  if (requestedRole !== 'resource_owner') return '/auth/status?setup_error=request_role'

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
