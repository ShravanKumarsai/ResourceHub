'use server'

import { revalidatePath } from 'next/cache'
import { accessContext } from '../access/context'
import type { Feedback } from '@/components/app/workflow-form'

const fields = {
  invite: ['email', 'kind'],
  revoke: ['id'],
  brand: ['accent', 'motto', 'latitude', 'longitude'],
  lab: ['id', 'name', 'department', 'services', 'operators', 'certifications', 'instructions', 'attest'],
  equipment: ['id', 'lab', 'method', 'samples', 'resolution'],
  unpublish: ['id'],
}

export async function configure(
  campus: string,
  action: keyof typeof fields,
  _: Feedback,
  form: FormData,
): Promise<Feedback & { token?: string }> {
  const context = await accessContext()
  if (!context || context.institution.id !== campus || !Object.hasOwn(fields, action)) {
    return { error: 'Check your campus and verify your authenticator.' }
  }
  const payload: Record<string, string> = { campus }
  for (const field of fields[action]) {
    if (form.has(field)) payload[field] = String(form.get(field)).trim()
  }
  const { data, error } = await context.supabase.rpc('campus_setup', { p_action: action, p_data: payload })
  if (error)
    return {
      error:
        error.code === '23505'
          ? 'This record already exists. Edit the existing entry.'
          : action === 'invite'
            ? 'Check the address. Students need a current roster entry.'
            : 'Check the details and your campus access, then try again.',
    }
  revalidatePath('/institution/onboarding')
  revalidatePath('/universities', 'layout')
  revalidatePath('/discover')
  return action === 'invite' ? { token: (data as { token: string }).token } : { message: 'Campus updated.' }
}
