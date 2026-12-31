'use server'

import { revalidatePath } from 'next/cache'
import { requireAuthenticatedUser } from '@/lib/auth/server'
import type { Feedback } from '@/components/app/workflow-form'
import { isUuid } from '@/lib/auth/access'

const messages: Record<string, string> = {
  emergency: 'Incident recorded and staff alerted in ResourceHub. Call 112 for emergency assistance.',
  pass: 'Safety check passed and acknowledgement recorded.',
  publish: 'Published. Borrowers must complete this revision before collection.',
  request: 'Practical assessment requested.',
  report: 'Sent for independent clearance.',
  clear: 'Usage interval restarted. Other safety holds remain in effect.',
  retire: 'Retired. The campus retains the equipment history.',
}

export async function saveSafety(
  id: string,
  action: string,
  _previous: Feedback,
  form: FormData,
): Promise<Feedback> {
  const { supabase } = await requireAuthenticatedUser()
  if (!isUuid(id)) return { error: 'Choose equipment again.' }
  const fields: Record<string, string> = { id }
  for (const key of [
    'note',
    'price',
    'purchased',
    'warranty',
    'hours',
    'technician',
    'order',
    'amount',
    'stamp',
    'label',
    'minimum',
    'quantity',
    'confirm',
    'video',
    'question',
    'answer',
    'revision',
    'member',
    'until',
    'source',
  ]) {
    const value = form.get(key)
    if (typeof value === 'string') fields[key] = value.trim()
  }
  if (fields.until) fields.until += '+05:30'
  const { error } = await supabase.rpc('equipment_safety', { p_action: action, p_data: fields })
  if (error) {
    if (error.code === 'P0001') return { error: error.message }
    if (error.code === '42501')
      return { error: 'Check your campus permissions and two-step verification, then retry.' }
    if (action === 'retire') return { error: 'Resolve active bookings and handovers before retiring this asset.' }
    return { error: 'Check your entries and refresh the latest equipment record.' }
  }
  revalidatePath('/equipment')
  revalidatePath('/training')
  return { message: messages[action] ?? 'Changes saved.' }
}
