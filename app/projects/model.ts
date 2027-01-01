export type Team = {
  profile: { affiliation?: string; orcid?: string; experience?: string }
  projects: { id: string; name: string; lead: boolean; phase:string; due?:string; done:number; total:number; budget:number; spent:number; unpriced:number }[]
  requests: { id: string; capacity: string; name: string; proposal: string; from: string }[]
}
export type Project = {
  phase:string; revision:number
  history?:{phase:string; revision:number; changed_at:string; proposal:string}[]
  suggestions?:{id:string;name:string}[]
  name: string; proposal: string; lead: boolean; id: string; budget: number; funding: string
  sessions: { id: string; name: string; starts_at: string; ends_at: string; planned: number | null; actual: number | null; status: string; rate: number | null }[]
  costs: { id: string; amount: number; label: string; created_at: string }[]
  people: {id:string; address:string; capacity:string; decision:string}[]
  applications: {id:string;name:string;status:string}[]
  choices: { id: string; name: string; starts_at: string; cost: number | null }[]
  planned: number; actual: number; adjustments: number; unpriced: number
}

export function balance(project: Pick<Project,'budget'|'actual'|'planned'|'adjustments'>) {
  return [project.budget,-project.actual,-project.planned,-project.adjustments].reduce((p,n)=>p+Math.round(n*100),0)/100
}

export function validOrcid(id: string) {
  if (!/^\d{4}-\d{4}-\d{4}-\d{3}[0-9X]$/.test(id)) return false
  const digits = id.replaceAll('-', '')
  const check = (12 - [...digits.slice(0,15)].reduce((n,v)=>(n+Number(v))*2,0)%11)%11
  return digits[15] === (check === 10 ? 'X' : String(check))
}

const localTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})
function inIndia(value: string) {
  return value ? localTime.format(new Date(value)) : ''
}

// Quote every cell and prevent untrusted labels being evaluated in spreadsheet tools.
export function statement(p: Project) {
  const rows = [
    ['Project',p.name,'Planning statement only','INR'],
    ['Session ID','Instrument','Start IST','End IST','Status','Rate','Planned','Usage'],
    ...p.sessions.map(s=>[s.id,s.name,inIndia(s.starts_at),inIndia(s.ends_at),s.status,s.rate,s.planned,s.actual]),
    ['Adjustment ID','Label','Recorded IST','Amount'],
    ...p.costs.map(c=>[c.id,c.label,inIndia(c.created_at),c.amount]),
    ['Budget','Planned','Usage','Adjustments','Available','Unpriced items'],
    [p.budget,p.planned,p.actual,p.adjustments,balance(p),p.unpriced],
  ]
  return rows.map(row=>row.map(cell=>{
    if (typeof cell==='number') return String(cell)
    const safe = (cell ?? '').replace(/^([\s\u0000-\u001f]*[=+@-])/, "'$1").replaceAll('"','""')
    return '"' + safe + '"'
  }).join(',')).join('\r\n')
}
