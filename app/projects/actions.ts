'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAuthenticatedUser } from '@/lib/auth/server'
import { isUuid } from '@/lib/auth/access'
import type { Feedback } from '@/components/app/workflow-form'
import { finance } from './finance-api'
import { validOrcid } from './model'

export async function saveProject(op: string, id: string, previous: Feedback, form: FormData): Promise<Feedback> {
  const {supabase} = await requireAuthenticatedUser()
  const data: Record<string,string> = {}
  for (const key of ['phase','revision','name','proposal','budget','funding','affiliation','orcid','experience','capacity','email','invite','decision','amount','key','label','booking','confirm']) {
    const v = form.get(key)
    if (typeof v === 'string') data[key]=v.trim()
  }
  if (data.orcid && !validOrcid(data.orcid.toUpperCase())) return {error:'Check the ORCID digits, including the final check digit.'}
  const result = await supabase.rpc('research_hub',{p_action:op,p_data:{ ...data,id }})
  if (result.error) {
    if (result.error.code === '23505') return {error:'This item was already recorded. Reload to see the latest list.'}
    return {error: result.error.code === 'P0001' ? result.error.message : 'Check your details and project permissions, then try again.'}
  }
  revalidatePath('/projects')
  if (op==='create' && isUuid(result.data)) redirect('/projects?id='+result.data)
  return {message:op==='invite'?'Invitation saved. Ask the recipient to open Projects with this email.':'Changes saved.'}
}


export async function recordFinance(
  action: 'allocate' | 'submit' | 'event' | 'approve' | 'decline' | 'settle',
  id: string,
  campus: string,
  previous: Feedback,
  form: FormData,
): Promise<Feedback> {
  const values: Record<string, string> = { id, campus }
  for (const key of ['centre', 'amount', 'kind', 'date', 'description', 'booking', 'key', 'receipt']) {
    const value = form.get(key)
    if (typeof value === 'string') values[key] = value.trim()
  }
  const { error } = await finance(action, values)
  if (error?.code === '23505') return { error: 'This session, entry or receipt is already on file.' }
  if (error) return { error: error.code === 'P0001' ? error.message : 'Check the details and your permissions, then retry.' }
  revalidatePath('/projects')
  revalidatePath('/projects/supervisor')
  revalidatePath('/institution/finance')
  return { message: 'Saved.' }
}

export async function saveEntry(project: string, action: 'complete' | 'add', previous: Feedback, form: FormData): Promise<Feedback> {
  const { notebook } = await import('./notebook-api')
  const fields: Record<string,string> = {project}
  for (const field of ['entry','kind','content','due','session','doi','published']) {
    const value = form.get(field)
    if (typeof value === 'string') fields[field] = value.trim()
  }
  if (fields.doi) fields.doi = fields.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
  const {error} = await notebook(action, fields)
  if (error?.code === '23505') return {error:'Already recorded. Check the notebook before retrying.'}
  if (error) return {error:error.code === 'P0001' ? error.message : 'Check your permissions, date and entry details.'}
  revalidatePath('/projects')
  revalidatePath('/student/dashboard')
  return {message:action === 'add' ? 'Added to the shared notebook.' : 'Milestone completed.'}
}
