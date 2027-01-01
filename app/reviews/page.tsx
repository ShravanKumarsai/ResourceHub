import { requireAuthenticatedUser } from '@/lib/auth/server'
import { WorkflowForm } from '@/components/app/workflow-form'
import { Textarea } from '@/components/ui/textarea'
import { PageHeader, SectionCard } from '@/components/page-header'
import { ToolWorkspace } from '@/components/app/tool-workspace'
import { record } from '../operator/actions'

export const metadata={title:'Department reviews'}
export default async function Reviews(){
  const {supabase}=await requireAuthenticatedUser()
  const {data,error}=await supabase.rpc('pilot_admin',{p_action:'assignments',p_data:{}})
  const items=(data??[]) as {id:string;name:string;campus:string;department:string;proposal?:string;student?:string}[]
  return <ToolWorkspace area="Department reviews">
    <PageHeader title="Department reviews" description="Make a recommendation to the campus administrator. Only the administrator can decide access."/>
    {error?<p role="alert">Reviews require a verified second factor and an active assignment.</p>:!items.length&&<p>No pending reviews in your assigned departments.</p>}
    {items.map(x=><SectionCard key={x.id} title={x.name}>
      <p className="mb-3 text-sm">{x.campus} · {x.department} · {x.student || x.proposal}</p>
      <WorkflowForm label="Record recommendation" action={record.bind(null,'recommend',{id:x.id})}>
        <label>Recommendation and rationale<Textarea name="reason" minLength={12} maxLength={800} required/></label>
      </WorkflowForm>
    </SectionCard>)}
  </ToolWorkspace>
}
