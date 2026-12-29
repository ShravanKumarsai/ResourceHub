import 'server-only'
import { cookies } from 'next/headers'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { requireAuthenticatedUser } from '@/lib/auth/server'

export const requireInstitutionAdmin = cache(async () => {
  const { supabase, user } = await requireAuthenticatedUser()
  const { data: memberships, error: membershipError } = await supabase
    .from('institution_memberships')
    .select('institution_id, institution_membership_roles!inner(role)')
    .eq('user_id', user.id)
    .eq('status', 'active')
    .eq('institution_membership_roles.role', 'institution_admin')
    .order('institution_id', { ascending: true })

  if (membershipError) throw membershipError

  const institutionIds = [...new Set((memberships ?? []).map((membership) => membership.institution_id))]
  if (!institutionIds.length) {
    redirect('/auth/status?institution_access=denied')
  }

  const { data: campuses, error: institutionError } = await supabase
    .from('institutions')
    .select('id, name, slug, is_active, staff_mfa_required, support_email, review_days')
    .in('id', institutionIds)
    .eq('is_active', true)
    .order('id', { ascending: true })


  if (institutionError) throw institutionError
  // A preference can only select an existing active grant for the current session.
  const preferred = (await cookies()).get('rh_admin_campus')?.value
  const institution = campuses?.find(item => preferred === user.id + ':' + item.id) ?? campuses?.[0]
  if (!institution) {
    redirect('/auth/status?institution_access=denied')
  }

  if (institution.staff_mfa_required && !user.factors?.some(f => f.factor_type === 'totp' && f.status === 'verified')) {
    redirect('/auth/enroll?workspace=institution_admin')
  }
  return { supabase, user, institution, campuses: campuses ?? [] }
})
