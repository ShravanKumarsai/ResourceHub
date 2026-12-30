import { requireAuthenticatedUser } from '@/lib/auth/server'
import { isUuid } from '@/lib/auth/access'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import type { Feedback } from '@/components/app/workflow-form'

type Desk = 'service_desk'
type Client = {
  rpc: (name: Desk, args: { p_action: string; p_data: Record<string, string> }) =>
    PromiseLike<{ data: unknown; error: { code: string; message: string } | null }>
}

async function request(desk: Desk, action: string, data: Record<string, string>) {
  const { supabase } = await requireAuthenticatedUser()
  return (supabase as unknown as Client).rpc(desk, { p_action: action, p_data: data })
}

export async function loadDesk<T>(desk: Desk, id?: string) {
  const result = await request(desk, id ? 'read' : 'list', id ? { id } : {})
  return result.error ? null : result.data as T
}

export async function saveDesk(desk: Desk, id: string, action: string, previous: Feedback, form: FormData): Promise<Feedback> {
  'use server'
  if (!isUuid(id) || desk !== 'service_desk') return { error: 'Choose equipment again.' }
  const data: Record<string, string> = {}
  for (const field of ['hours','item','quantity','minimum','revision','job','technician','cost','confirm','note','report']) {
    const value = form.get(field)
    if (typeof value === 'string') data[field] = value.trim()
  }
  const { error } = await request(desk, action, { ...data, id })
  if (error) {
    if (error.code === 'P0001') return { error: error.message }
    if (error.code === '23505') return { error: 'Already recorded. Refresh to see the latest record.' }
    if (action === 'retire') return { error: 'Resolve all bookings and service holds before retiring this unit.' }
    return { error: 'Check the form and your campus permissions, then try again.' }
  }
  revalidatePath('/equipment')
  if (action === 'retire') redirect('/equipment')
  return { message: 'Changes saved.' }
}
