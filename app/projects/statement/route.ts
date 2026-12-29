import { requireAuthenticatedUser } from '@/lib/auth/server'
import { isUuid } from '@/lib/auth/access'
import { statement, type Project } from '../model'

export async function GET(request: Request) {
  const {supabase} = await requireAuthenticatedUser()
  const id = new URL(request.url).searchParams.get('id')
  const headers = {'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}
  if (!isUuid(id)) return new Response(null,{status:400,headers})
  const {data,error} = await supabase.rpc('research_hub',{p_action:'statement',p_data:{id}})
  if (error || !data) return new Response(null,{status:404,headers})
  return new Response('\ufeff'+statement(data as unknown as Project),{headers:{...headers,
    'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="resourcehub-'+id+'.csv"'}})
}
