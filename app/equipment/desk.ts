import { requireAuthenticatedUser } from '@/lib/auth/server'
import { isUuid } from '@/lib/auth/access'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import type { Feedback } from '@/components/app/workflow-form'

type Desk = 'service_desk' | 'safety_desk'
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

export async function loadWorkshop<T>(action: 'lab_overview' | 'lab_reviews' | 'lab_read', id?: string) {
  const result = await request('service_desk', action, id ? { id } : {})
  return result.error ? null : result.data as T
}

export async function saveDesk(desk: Desk, id: string, action: string, previous: Feedback, form: FormData): Promise<Feedback> {
  'use server'
  if (!isUuid(id) || (desk !== 'service_desk' && desk !== 'safety_desk')) return { error: 'Choose equipment again.' }
  const data: Record<string, string> = {}
  for (const field of ['hours','item','quantity','minimum','revision','job','technician','cost','confirm','note','report','version','video','question','correct','answer','partner','booking','key','member','until','acquisition','floor','cell','units','estimate','purchase','paid','previous']) {
    const value = form.get(field)
    if (typeof value === 'string') data[field] = value.trim()
  }
  if (data.until) data.until += '+05:30'
  const { error, data: result } = await request(desk, action, { ...data, id })
  if (error) {
    if (error.code === '42501' && ['lab_approve', 'lab_decline'].includes(action))
      return { error: 'Review requires a different campus administrator signed in with two-step verification.' }
    if (error.code === '23514' && action === 'lab_asset') return { error: 'Enter both a floor and grid square or clear both.' }
    if (error.code === '23505' && action === 'lab_request') return { error: 'A request is already open. Refresh to view it.' }
    if (error.code === 'P0001') return { error: error.message }
    if (error.code === '23505') return { error: 'Already recorded. Refresh to see the latest record.' }
    if (action === 'retire') return { error: 'Resolve all bookings and service holds before retiring this unit.' }
    return { error: 'Check the form and your campus permissions, then try again.' }
  }
  revalidatePath(desk === 'safety_desk' ? '/training' : '/equipment')
  if (desk === 'service_desk') {
    revalidatePath('/owner/dashboard')
    revalidatePath('/owner/lab')
  }
  if (action === 'assess' && result === false) return { error: 'Review the procedure and try again in one minute.' }
  if (action === 'hazard') return { message: 'Critical incident recorded. Campus staff have been notified.' }
  if (action === 'retire') redirect('/equipment')
  return { message: 'Changes saved.' }
}
