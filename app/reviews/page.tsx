import { requireAuthenticatedUser } from '@/lib/auth/server'
import { WorkflowForm } from '@/components/app/workflow-form'
import { Textarea } from '@/components/ui/textarea'
import { PageHeader, SectionCard } from '@/components/page-header'
import { RouteLink } from '@/components/ui/route-link'
import { record } from '../operator/actions'

export const metadata={title:'Department reviews'}
export default async function Reviews(){
  const {supabase}=await requireAuthenticatedUser()
  const {data,error}=await supabase.rpc('pilot_admin',{p_action:'assignments',p_data:{}})
  const items=(data??[]) as {id:string;name:string;campus:string;department:string;proposal?:string;student?:string}[]
  return <main id="main" className="container-page space-y-5 py-10 wrap-anywhere">
    <RouteLink href="/auth/status" className="text-link underline">Workspaces</RouteLink>
    <PageHeader title="Department reviews" description="Make a recommendation to the campus administrator. Only the administrator can decide access."/>
    {error?<p role="alert">Reviews require a verified second factor and an active assignment.</p>:!items.length&&<p>No pending reviews in your assigned departments.</p>}
    {items.map(x=><SectionCard key={x.id} title={x.name}>
      <p className="mb-3 text-sm">{x.campus} · {x.department} · {x.student || x.proposal}</p>
      <WorkflowForm label="Record recommendation" action={record.bind(null,'recommend',{id:x.id})}>
        <label>Recommendation and rationale<Textarea name="reason" minLength={12} maxLength={800} required/></label>
      </WorkflowForm>
    </SectionCard>)}
  </main>
}
