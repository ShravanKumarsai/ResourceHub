'use server'

import { revalidatePath } from 'next/cache'
import { requireAuthenticatedUser } from '@/lib/auth/server'
import type { Feedback } from '@/components/app/workflow-form'

export async function record(op: string, scope: {id?: string; campus?: string}, previous: Feedback, form: FormData): Promise<Feedback> {
  const {supabase} = await requireAuthenticatedUser()
  const fields: Record<string,string> = {}
  for (const name of ['reason','domain','checked','slug','email','department','begins','ends']) {
    const v = form.get(name)
    if (typeof v === 'string') fields[name]=v.trim()
  }
  const {error}=await supabase.rpc('pilot_admin',{p_action:op,p_data:{...fields,...scope}})
  if(error) return {error:error.code==='P0001'?error.message:error.code==='23505'?'Already registered. Check the domain and campus name.':'Verify your permissions, the selected account and the dates.'}
  revalidatePath(op==='recommend'?'/reviews':scope.campus?'/institution/pilot':'/operator')
  return {message:'Recorded in the review history.'}
}
