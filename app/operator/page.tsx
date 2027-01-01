import { RouteLink as Link } from '@/components/ui/route-link'
import { ToolWorkspace } from '@/components/app/tool-workspace'
import { OperatorSafety } from './operator-safety'
import { notFound } from 'next/navigation'
import { requireAuthenticatedUser } from '@/lib/auth/server'
import { WorkflowForm } from '@/components/app/workflow-form'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { PageHeader, SectionCard } from '@/components/page-header'
import { record } from './actions'

type Queue = {
  applications: {id:string;name:string;domain:string;website:string;email:string;duplicate:boolean}[]
  unverified: {id:string;name:string;contact?:string}[]
  delivery: {failures:number;delayed:number}
}
export const metadata={title:'University verification'}
export default async function Operator(){
  const {supabase}=await requireAuthenticatedUser()
  const {data,error}=await supabase.rpc('pilot_admin',{p_action:'queue',p_data:{}})
  if(error||!data) notFound()
  const {applications,unverified,delivery}=data as unknown as Queue
  return <ToolWorkspace area="Network administration" links={<>
      <Link href="/operator" aria-current="page">University verification</Link>
      <Link href="/support?view=staff">Support queue</Link>
      <Link href="/operator/impact">University network</Link>
    </>}>
    <PageHeader title="University verification" description="Contact the registrar using an independently sourced number. Confirm the applicant’s authority, domain and support contact. Do not rely on the submitted website."/>
    <p role={delivery.delayed||delivery.failures?'alert':'status'} className="rounded-xl border border-line p-4 text-sm">Last seven days · {delivery.failures} failed deliveries · {delivery.delayed} queued over five minutes. Provider acceptance does not confirm arrival.</p>
    <OperatorSafety/>
    <h2 className="text-xl font-semibold">New universities ({applications.length})</h2>
    {applications.map(a=><SectionCard key={a.id} title={a.name}>
      <p className="mb-4 text-sm">{a.email} · {a.website} · {a.domain}</p>
      {a.duplicate?<p role="alert">Existing campus or domain found. Resolve the duplicate before proceeding.</p>:<Verification id={a.id} registration/>}
      <details className="mt-3"><summary className="cursor-pointer py-3">Decline registration</summary>
        <WorkflowForm label="Decline application" danger action={record.bind(null,'reject',{id:a.id})}><label>Private reason<Textarea name="reason" required minLength={12} maxLength={800}/></label></WorkflowForm>
      </details>
    </SectionCard>)}
    <h2 className="text-xl font-semibold">Existing campuses without a verified domain</h2>
    {unverified.map(c=><SectionCard key={c.id} title={c.name}><p className="mb-4 text-sm">{c.contact || 'Support contact missing'}</p><Verification id={c.id}/></SectionCard>)}
  </ToolWorkspace>
}
function Verification({id,registration}:{id:string;registration?:boolean}){
  return <WorkflowForm label={registration?'Verify and create university':'Verify domain'} action={record.bind(null,registration?'verify':'domain',{id})}>
    <label>Confirmed email domain<Input name="domain" required placeholder="university.ac.in"/></label>
    {registration && <label>University URL slug<Input name="slug" required minLength={3} maxLength={63}/></label>}
    <label>Private verification record and reference<Textarea name="reason" minLength={12} maxLength={800} required/></label>
    <label className="grid-cols-[auto_1fr] items-center"><input type="checkbox" name="checked" value="yes" required/>I independently confirmed the registrar, authority and email domain.</label>
  </WorkflowForm>
}
