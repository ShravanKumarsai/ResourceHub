'use server'

import { revalidatePath } from 'next/cache'
import { requireAuthenticatedUser } from '@/lib/auth/server'
import { isResourceId } from '@/lib/resources/resource-id'
import type { Feedback } from '@/components/app/workflow-form'

type Action = 'save' | 'remove' | 'rate' | 'request' | 'withdraw' | 'watch'
type CommunityClient = {
  rpc(name:'discovery_community', args:{p_action: Action; p_data:Record<string,string>}): PromiseLike<{error:{code:string}|null}>
}

export async function updateDiscovery(action: Action, context: string, previous: Feedback, form: FormData): Promise<Feedback> {
  const { supabase } = await requireAuthenticatedUser()
  const label = String(form.get('label') ?? '').trim()
  const id = action === 'request' ? String(form.get('campus')) : context
  if (action !== 'save' && !isResourceId(id)) return {error:'Choose a valid item.'}
  if (action === 'watch') {
    const date = String(form.get('day') ?? '')
    const {error} = await supabase.rpc('session_planner',{p_action:'watch',p_data:{
      ids:[id],label,filters:{from:date,until:date,after:form.get('start')?.toString() || '00:00',
        before:form.get('until')?.toString() || '23:59',minutes:Number(form.get('minutes')),travel:0},
    }})
    if (error) return {error:error.code === 'P0001' ? error.message : error.code === '23505' ? 'That alert name is taken.' : 'Check your campus access, date and duration.'}
    revalidatePath('/student/planner')
    return {message:'One-time alert saved. Manage it in Session planner.'}
  }
  const {error} = await (supabase as unknown as CommunityClient).rpc('discovery_community',{
    p_action:action, p_data:action==='save' ? {label,filters:context} : {id,label,stars:String(form.get('stars') ?? '')},
  })
  if(error) return {error:error.code==='23505' ? 'Already saved. Try another name.' :
    error.code==='54000' ? 'Remove an old entry first.' : 'Check the details and your campus access.'}
  revalidatePath('/discover')
  revalidatePath('/student/explore/discovery')
  return {message:({save:'Search saved.',remove:'Search removed.',rate:'Your rating was recorded.',request:'Request shared with campus administrators.',withdraw:'Request withdrawn.'})[action]}
}
