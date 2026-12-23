import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { Operations } from '@/components/resource/asset-operations'

export async function readEquipment(id:string){
  const client=await createClient()
  const {data,error}=await client.rpc('equipment_operations',{p_id:id})
  if(error||!data) return null
  return data as Operations
}
