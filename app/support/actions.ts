'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import type { Feedback } from '@/components/app/workflow-form'
import { requireAuthenticatedUser } from '@/lib/auth/server'
import { isUuid } from '@/lib/auth/access'

export async function sendTicket(
  action: 'create' | 'close' | 'reply' | 'reopen',
  staff: boolean,
  previous: Feedback,
  form: FormData,
): Promise<Feedback> {
  const { supabase } = await requireAuthenticatedUser()
  const payload: Record<string, string> = {}
  for (const key of ['campus', 'subject', 'body', 'id', 'revision']) {
    const value = form.get(key)
    if (typeof value === 'string') payload[key] = value.trim()
  }
  const { data, error } = await supabase.rpc('support_action', { p_action: action, p_data: payload })
  if (error?.code === '40001') return { error: 'This ticket changed. Copy your edits, then refresh to read the latest response.' }
  if (error?.code === '54000') return { error: 'Ticket or conversation limit reached. Close resolved requests or try again tomorrow.' }
  if (error?.code === '22023') return { error: 'Enter a subject and a message with more than just spaces.' }
  if (error || !data || typeof data !== 'object' || !('id' in data) || !isUuid(data.id)) {
    return { error: 'Unable to save. Check your access and try again.' }
  }
  revalidatePath('/support')
  const url = new URLSearchParams({ id: data.id })
  if (staff) url.set('view', 'staff')
  if (data.state === 'closed') url.set('state', 'closed')
  redirect('/support?' + url + '#conversation')
}
