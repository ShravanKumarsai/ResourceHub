// Private inventory only. All verdicts go through the monitored ClamAV workflow.
import { createClient } from '@supabase/supabase-js'

if (!process.argv.includes('--retention')) throw new Error('Use the Private evidence scanner workflow for scanning.')
const client=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,
  {auth:{persistSession:false,autoRefreshToken:false}})

async function rpc(p_action,p_data={}){
  const {data,error}=await client.rpc('scan_evidence',{p_action,p_data})
  if(error) throw new Error('Scanner database unavailable')
  return data
}
console.log(JSON.stringify(await rpc('retention')))
