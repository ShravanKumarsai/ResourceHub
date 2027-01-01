'use server'

import { revalidatePath } from 'next/cache'
import type { Feedback } from '@/components/app/workflow-form'
import { isUuid } from '@/lib/auth/access'
import { safetyCenter } from './api'

export async function saveSafety(
  action: 'revoke' | 'consent' | 'dispute' | 'resolve',
  target: string,
  previous: Feedback,
  form: FormData,
): Promise<Feedback> {
  if (!['revoke', 'consent', 'dispute', 'resolve'].includes(action)) return { error: 'Unknown action.' }
  if (action === 'revoke' && (!isUuid(target) || form.get('confirm') !== 'yes')) {
    return { error: 'Confirm the session you want to sign out.' }
  }
  if (action==='revoke' && !(await safetyCenter<boolean>('recent')).data)
    return {error:'Choose “Confirm sign-in again” at the top of Security, then retry within 15 minutes.'}
  const note = String(form.get('note') ?? '').trim()
  const id = action === 'dispute' ? String(form.get('application') ?? '') : target
  const { error } = await safetyCenter(action, { id, note, allowed: form.get('allowed') === 'yes' })
  if (error?.code === '23505') return { error: 'A dispute is already open for this application.' }
  if (error) return { error: action === 'revoke'
    ? 'Session revocation failed. Reload the list or sign out of all other devices.'
    : 'Check the details and your access, then retry.' }
  revalidatePath('/security')
  revalidatePath('/access')
  revalidatePath('/operator')
  return { message: 'Saved.' }
}

export async function revokeOthers(previous: Feedback, form: FormData): Promise<Feedback> {
  const { requireAuthenticatedUser } = await import('@/lib/auth/server')
  const { supabase } = await requireAuthenticatedUser()
  if (form.get('confirm') !== 'yes') return { error: 'Confirm signing out all other devices.' }
  if (!(await safetyCenter<boolean>('recent')).data)
    return {error:'Choose “Confirm sign-in again” at the top of Security, then retry within 15 minutes.'}
  const { error } = await supabase.auth.signOut({ scope: 'others' })
  if (error) return { error: 'Unable to sign out other devices. Please retry.' }
  revalidatePath('/security')
  return { message: 'Signed out other devices.' }
}
