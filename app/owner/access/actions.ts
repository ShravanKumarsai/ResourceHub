'use server'

import { revalidatePath } from 'next/cache'
import { requireWorkspaceRole } from '@/lib/auth/workspace'
import { isUuid } from '@/lib/auth/access'
import { modes, parseRate } from '@/lib/resources/campus'
import { logSupabaseError } from '@/lib/supabase/dev-error'

export async function savePolicy(
  _previous: { error?: string; saved?: boolean },
  form: FormData,
): Promise<{ error?: string; saved?: boolean }> {
  const { supabase } = await requireWorkspaceRole('resource_manager')
  const id = form.get('resource')
  const mode = form.get('mode')
  if (!isUuid(id) || typeof mode !== 'string' || !Object.hasOwn(modes, mode)) {
    return { error: 'Select a valid resource and access policy.' }
  }
  const department = mode === 'department' ? form.get('department') : null
  if (mode === 'department' && (typeof department !== 'string' || !department.trim() || department.length > 120)) {
    return { error: 'Choose the department that can use this resource.' }
  }
  const visitorRate = mode === 'external' || mode === 'restricted' ? parseRate(form.get('visitor_rate')) : null
  const partnerRate = mode === 'external' || mode === 'partners' ? parseRate(form.get('partner_rate')) : null
  if (Number.isNaN(visitorRate) || Number.isNaN(partnerRate)) {
    return { error: 'Use a non-negative rupee amount with up to two decimal places.' }
  }

  // The database checks current ownership, membership and campus scope on every write.
  const { data, error } = await supabase.rpc('campus_access', {
    p_action: 'policy',
    p_data: {
      resource_id: id, mode, department: typeof department === 'string' ? department.trim() : null,
      visitor_rate: visitorRate, partner_rate: partnerRate,
    },
  })
  if (error || !data) {
    if (error) logSupabaseError('Resource policy update failed', error)
    return { error: 'The policy was not saved. Check your access and department, then try again.' }
  }
  revalidatePath('/owner/access')
  revalidatePath('/universities', 'layout')
  revalidatePath('/resources/' + id)
  revalidatePath('/student/explore/' + id)
  revalidatePath('/access')
  return { saved: true }
}
