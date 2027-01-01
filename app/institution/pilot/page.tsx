import { CircleCheck, CircleDashed } from 'lucide-react'
import { record } from '@/app/operator/actions'
import { WorkflowForm } from '@/components/app/workflow-form'
import { Input } from '@/components/ui/input'
import { RouteLink as Link } from '@/components/ui/route-link'
import { PageHeader, SectionCard } from '@/components/page-header'
import { formatDateTime } from '@/lib/format'
import { accessContext } from '../access/context'

type Readiness = {
  name:string;domain:string|null;contact:string|null;days:number;required:boolean;admins:number
  listed:number;external:number;partners:number;overdue:number
  delegates:{id:string;name:string;department:string;begins:string;ends:string}[]
  holds:{id:string;kind:string;held:boolean;date:string}[]
}
export const metadata={title:'Campus readiness'}
function Reason(){
  return <label>Reason for the audit record<Input name="reason" required minLength={12} maxLength={800}/></label>
}
export default async function Pilot(){
  const context=await accessContext()
  if (!context) return <Link href="/institution/access" className="text-link underline">Set up two-step verification to continue</Link>
  const campus=context.institution.id
  const [{data,error}, snapshot] = await Promise.all([
    context.supabase.rpc('pilot_admin',{p_action:'readiness',p_data:{campus}}),
    context.supabase.rpc('support_snapshot',{p_data:{pilot:campus}}),
  ])
  const pilot = snapshot.data as unknown as {
    sessions:number; borrowers:number; completed:number; cancelled:number; disrupted:number
    waiting:number; oldest:string|null
  } | null
  if (error || !data) return <p role="alert">Campus readiness is unavailable. Verify your sign-in and try again.</p>
  const x=data as unknown as Readiness
  const checks:[boolean,string,string,string][]=[
    [Boolean(x.domain),x.domain||'Domain unverified','Request independent registrar verification','profile'],
    [Boolean(x.contact),x.contact||'Support email missing','Review contact and '+x.days+' day target','profile'],
    [x.admins>=2,x.admins+' administrators with MFA','Rehearse recovery before enforcing MFA','roster'],
    [x.listed>0,x.listed+' published listings','Confirm research use, safety and rates with the lab','profile'],
    [x.external>0,x.external+' listings open to researchers','Test an external application','requests'],
    [x.partners>0,x.partners+' active partnerships','Review endorsement and liability rules','partners'],
    [x.overdue===0,x.overdue+' overdue reviews','Review waiting applications','requests'],
  ]
  return <div className="space-y-6 wrap-anywhere">
    <PageHeader title="Campus readiness" description={x.name+' · Staff MFA '+(x.required?'required':'optional')}/>
    <SectionCard title="Campus activity" description="Sessions scheduled to start in the past 30 days. Disruptions may overlap with cancellations."
      actions={<Link className="inline-flex min-h-11 items-center font-medium text-link underline" href="/support?view=staff">Support queue</Link>}>
      {pilot ? <>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {[['Bookings',pilot.sessions], ['Borrowers',pilot.borrowers], ['Completed',pilot.completed],
            ['Cancelled',pilot.cancelled], ['Disrupted',pilot.disrupted]].map(([label,value]) =>
            <div key={label}><dt className="text-sm text-ink-muted">{label}</dt><dd className="text-2xl font-semibold tabular-nums">{value}</dd></div>)}
        </dl>
        <p className="mt-4 border-t border-line pt-4 text-sm">{pilot.waiting} tickets currently waiting for staff
          {pilot.oldest && ' · Oldest update '+formatDateTime(pilot.oldest)}</p>
      </> : <p role="status">Activity counts are temporarily unavailable.</p>}
    </SectionCard>
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <SectionCard title="Pilot checklist">
        <p className="text-sm text-ink-muted">Live counts only. Confirm approvals, safety and recovery with your university before launch.</p>
        {checks.map(([pass,title,task,view])=>{
          const Status=pass?CircleCheck:CircleDashed
          return <Link key={task} className="flex gap-3 border-b border-line py-4 text-sm hover:text-link" href={'/institution/access?view='+view}>
            <Status aria-hidden className={pass?'text-status-approved':'text-ink-muted'} size={20}/>
            <span><span className="sr-only">{pass?'Present':'Action needed'}. </span><strong>{title}</strong><span className="block text-ink-muted">{task}</span></span>
          </Link>
        })}
      </SectionCard>
      <SectionCard title="Department recommendations">
        <p className="mb-4 text-sm">Assign an active manager or administrator for up to 90 days. They can recommend a decision from <Link href="/reviews" className="text-link underline">Department reviews</Link>. They cannot grant access through this assignment.</p>
        <WorkflowForm action={record.bind(null,'delegate',{campus})} label="Assign reviewer">
          <label>Staff email<Input name="email" type="email" required/></label>
          <label>Department as entered on applications<Input name="department" required maxLength={120}/></label>
          <div className="grid gap-3 sm:grid-cols-2"><label>Start (IST)<Input type="date" name="begins" required/></label><label>End (IST)<Input type="date" name="ends" required/></label></div>
          <Reason/>
        </WorkflowForm>
        {x.delegates.map(d=><details className="mt-4 border-t border-line text-sm" key={d.id}>
          <summary className="cursor-pointer py-4">{d.name} · {d.department} · {d.begins} – {d.ends}</summary>
          <WorkflowForm action={record.bind(null,'revoke',{campus,id:d.id})} label="Revoke assignment" danger><Reason/></WorkflowForm>
        </details>)}
      </SectionCard>
    </div>
    <SectionCard title="Document holds">
      <p className="text-sm text-ink-muted">Scanned evidence only. Hold disputed cases to exclude them from retention review. The review never deletes a document automatically.</p>
      {x.holds.map(h=><details className="border-b border-line text-sm" key={h.id}>
        <summary className="cursor-pointer py-4">{h.kind} · {formatDateTime(h.date)} · {h.id} · {h.held?'On hold':'Standard retention'}</summary>
        <WorkflowForm action={record.bind(null,h.held?'release':'hold',{campus,id:h.id})} label={h.held?'Release hold':'Place on hold'} danger><Reason/></WorkflowForm>
      </details>)}
    </SectionCard>
  </div>
}
