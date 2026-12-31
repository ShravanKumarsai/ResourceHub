'use server'

import { revalidatePath } from 'next/cache'
import { requireAuthenticatedUser } from '@/lib/auth/server'
import type { Feedback } from '@/components/app/workflow-form'

export async function securityChange(
  action: string,
  id: string | undefined,
  _: Feedback,
  form: FormData,
): Promise<Feedback> {
  const { supabase } = await requireAuthenticatedUser()
  const { error } = await supabase.rpc('safety_center', {
    p_action: action,
    p_data: {
      id,
      campus: form.get('campus')?.toString(),
      decision: form.get('decision')?.toString(),
      note: form.get('note')?.toString(),
    },
  })
  if (error)
    return {
      error:
        error.code === '23505'
          ? 'You already have an open dispute for this campus.'
          : error.code === 'P0001'
            ? error.message
            : 'Check your access and try again.',
    }
  revalidatePath('/security')
  revalidatePath('/operator')
  return { message: 'Change recorded.' }
}
