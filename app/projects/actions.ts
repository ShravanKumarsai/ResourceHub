'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAuthenticatedUser } from '@/lib/auth/server'
import { isUuid } from '@/lib/auth/access'
import type { Feedback } from '@/components/app/workflow-form'
import { validOrcid } from './model'

export async function saveProject(op: string, id: string, previous: Feedback, form: FormData): Promise<Feedback> {
  const {supabase} = await requireAuthenticatedUser()
  const data: Record<string,string> = {}
  for (const key of ['name','proposal','budget','funding','affiliation','orcid','experience','capacity','email','invite','decision','amount','key','label','booking','confirm']) {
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

export async function updateLedger(op:string, scope:{project?:string;campus?:string;id?:string}, _:Feedback, form:FormData):Promise<Feedback>{
  const {supabase}=await requireAuthenticatedUser()
  const fields:Record<string,string>={}
  for(const key of ['booking','kind','summary','date','fund','allocation','centre','receipt']){
    const value=form.get(key)
    if(typeof value==='string') fields[key]=value.trim()
  }
  const {error}=await supabase.rpc('project_ledger',{p_action:op,p_data:{...fields,...scope}})
  if(error) return {error:error.code==='23505'?'This session, reference or cost centre is already recorded.':error.code==='P0001'?error.message:'Review your entries, role and two-step verification.'}
  revalidatePath('/projects')
  revalidatePath('/institution/finance')
  return {message:'Recorded.'}
}
