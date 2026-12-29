// Run in a trusted worker with a current, local ClamAV installation.
// Never pass applicant paths to a shell, external scanning service or log.
import { spawn } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'

const client=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,
  {auth:{persistSession:false,autoRefreshToken:false}})

async function rpc(p_action,p_data={}){
  const {data,error}=await client.rpc('scan_evidence',{p_action,p_data})
  if(error) throw new Error('Scanner database unavailable')
  return data
}
function scan(bytes){
  if (bytes.length>5242880 || !bytes.subarray(0,5).equals(Buffer.from('%PDF-'))) return false
  return new Promise((resolve,reject)=>{
    const child=spawn('clamscan',['--no-summary','--quiet','-'],{stdio:['pipe','ignore','ignore'],timeout:60000,env:{PATH:process.env.PATH}})
    child.on('error',reject)
    child.stdin.on('error',reject)
    child.on('close',code=>code===0||code===1?resolve(code===0):reject(new Error('ClamAV unavailable')))
    child.stdin.end(bytes)
  })
}
if(process.argv.includes('--retention')){
  console.log(JSON.stringify(await rpc('retention')))
}else{
  let checked=0,quarantined=0
  for(const {id,path,generation} of await rpc('pending')){
    const {data,error}=await client.storage.from('access-evidence').download(path)
    if(error){process.exitCode=1;continue}
    const clean=await scan(Buffer.from(await data.arrayBuffer()))
    if(await rpc('verdict',{id,generation,clean})){
      checked++
      if(!clean) quarantined++
    }
  }
  console.log({checked,quarantined})
}
