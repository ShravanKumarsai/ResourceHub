import { NewProject } from './new-project'
import { TaskGuide } from '@/components/app/task-guide'
import { Notebook } from './notebook'
import { Suspense } from 'react'
import { Folders, Contact, CalendarDays, FileText, Users, Wallet } from 'lucide-react'
import { JumpLinks, ToolWorkspace } from '@/components/app/tool-workspace'
import { notFound } from 'next/navigation'
import { ArrowUpRight, BookOpen } from 'lucide-react'
import { requireAuthenticatedUser } from '@/lib/auth/server'
import { isUuid } from '@/lib/auth/access'
import { RouteLink as Link } from '@/components/ui/route-link'
import { buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { SectionCard, PageHeader } from '@/components/page-header'
import { WorkflowForm } from '@/components/app/workflow-form'
import { formatINR, formatDateTime, formatDate } from '@/lib/format'
import { Ledger } from './ledger'
import { saveProject } from './actions'
import { balance, type Project, type Team } from './model'

export const metadata = { title:'Research projects' }

export default async function Projects({searchParams}:{searchParams:Promise<{id?:string;notes?:string}>}) {
  const {supabase} = await requireAuthenticatedUser()
  const {id,notes} = await searchParams
  if (id && !isUuid(id)) notFound()
  const {data,error}=await supabase.rpc('research_hub',{p_action:id?'detail':'mine',p_data:id?{id}:{}})
  if (error?.code==='42501') notFound()
  if (error || !data) return <ToolWorkspace area="Research">
    <PageHeader title="Projects unavailable" description="We couldn’t load your projects. Try again in a moment." />
    <Link className="text-link underline" href="/projects">Reload projects</Link>
  </ToolWorkspace>
  return <ToolWorkspace area="Research" links={id && <Link href="/projects">← All projects</Link>}>
    {id ? <Detail page={Math.max(1,Math.min(10001,Math.floor(Number(notes))||1))} p={data as unknown as Project}/> : <Index team={data as unknown as Team}/>}
  </ToolWorkspace>
}
function Index({team}:{team:Team}) {
  return <>
    <PageHeader title="Research projects" description="Keep your proposal, team and equipment costs together. You can reuse the proposal when you apply for access."
      actions={<NewProject/>} />
    <TaskGuide title="How do projects work?" steps={[
      ['Write a proposal', 'Give your project a title and estimate its budget. You can start at ₹0.'],
      ['Apply for equipment', 'Open the project and choose “Apply for equipment”. The university reviews your request separately.'],
      ['Track your work', 'Invite colleagues and link bookings to share session times and costs. Add milestones and notes as you go.'],
    ]} />
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <div className="min-w-0 space-y-5">
        <SectionCard icon={<Folders />} title="My projects" actions={<span className="text-sm font-medium text-ink-muted">{team.projects.length} total</span>}>
          {team.projects.map(p=><Link key={p.id} className="flex min-h-16 items-center gap-3 border-b border-line py-3 font-semibold hover:text-link" href={'/projects?id='+p.id}>
            <BookOpen aria-hidden className="shrink-0 text-link" size={20}/><span className="flex-1">{p.name}<span className="block text-xs font-normal text-ink-muted">{p.lead?'Project lead':'Team member'} · {p.phase}</span>
              {!!p.total && <span className="mt-2 block text-sm font-normal">{p.done} of {p.total} milestones{p.due && ' · Next due '+formatDate(p.due)}
                <progress className="block h-2 w-full accent-navy" aria-label="Completed milestones" max={p.total} value={p.done}/></span>}
              <span className={'mt-2 block text-sm font-medium '+(p.spent>p.budget?'text-status-rejected':'text-ink-muted')}>
                {formatINR(p.spent)} committed of {formatINR(p.budget)}{p.spent>p.budget?' · Over budget':''}{!!p.unpriced && ' · Unpriced items'}
              </span></span><ArrowUpRight aria-hidden size={16}/>
          </Link>)}
          {!team.projects.length && <div className="space-y-3 text-sm text-ink-muted">
            <p>No projects yet. Create one or accept a team invitation here. You can also apply directly for equipment.</p>
            <Link className="inline-flex min-h-11 items-center gap-1.5 font-medium text-link hover:underline" href="/universities?audience=researcher">Find research equipment <ArrowUpRight aria-hidden size={16}/></Link>
          </div>}
        </SectionCard>
        {team.requests.map(r=><SectionCard key={r.id} title={r.name}>
          <p className="text-sm">{r.from || 'A colleague'} invited you as a {r.capacity}. {r.capacity==='supervisor' && 'Endorsement requires campus staff access and MFA. '}Accepting shares project costs and session details with you. Equipment permissions require separate approval.</p>
          <p className="my-4 whitespace-pre-line text-sm">{r.proposal}</p>
          <WorkflowForm action={saveProject.bind(null,'respond',r.id)} label="Record decision">
            <NativeSelect aria-label="Invitation response" name="decision" required defaultValue=""><option value="">Choose a response</option><option value="accepted">{r.capacity==='supervisor'?'Endorse project':'Join project'}</option><option value="declined">Decline</option></NativeSelect>
          </WorkflowForm>
        </SectionCard>)}
      </div>
        <SectionCard icon={<Contact />} title="Research profile" description="Optional. Reuse these details in research applications.">
          {team.profile.orcid && <a className="mb-3 inline-flex min-h-11 items-center gap-2 text-sm text-link underline" href={'https://orcid.org/'+team.profile.orcid} rel="noreferrer">View public ORCID record <ArrowUpRight className="size-4" aria-hidden/></a>}
          <WorkflowForm action={saveProject.bind(null,'profile','')} label="Save profile">
            <label>Affiliation<Input name="affiliation" maxLength={160} defaultValue={team.profile.affiliation || ''}/></label>
            <label>ORCID iD · self-reported<Input name="orcid" placeholder="0000-0000-0000-0000" defaultValue={team.profile.orcid || ''}/></label>
            <label>Experience<Textarea name="experience" maxLength={2000} defaultValue={team.profile.experience || ''}/></label>
          </WorkflowForm>
        </SectionCard>
    </div>
  </>
}
function Detail({p,page}:{p:Project;page:number}) {
  const action=(op:string)=>saveProject.bind(null,op,p.id)
  return <>
    <PageHeader title={p.name} description={(p.funding || 'Research project')+' · '+p.phase+' · Revision '+p.revision} actions={<Link href={'/access?kind=researcher&projectId='+p.id} className={buttonVariants()}>Apply for equipment</Link>}/>
    {balance(p)<0 && <p role="status" className="rounded-xl bg-status-rejected-bg p-4 font-medium text-status-rejected">Over planning budget by {formatINR(-balance(p))}. Check booked sessions and adjustments.</p>}
    <JumpLinks sections={{sessions:'Sessions', grant:'Grant', timeline:'Timeline', notebook:'Notebook', ...(p.lead ? { team:'Team' } : {}), budget:'Budget'}}/>
    <div className="grid grid-cols-2 gap-4 rounded-xl bg-navy p-5 text-white md:grid-cols-5">
      {Object.entries({Budget:p.budget,Planned:p.planned,Usage:p.actual,Adjustments:p.adjustments,Remaining:balance(p)}).map(([k,v])=><div key={k}>
        <span className="text-xs">{k}</span><strong className={'block text-xl tabular-nums '+(k==='Remaining'?'text-emphasis':'')}>{formatINR(v)}</strong>
      </div>)}
    </div>
    <p className="text-sm text-ink-muted">Planning estimate only. Usage reflects recorded loan hours. Grant commitments are accounted for separately. {p.unpriced>0 && p.unpriced+' unpriced sessions excluded.'}</p>
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <div className="min-w-0 space-y-5">
        <SectionCard icon={<CalendarDays />} id="sessions" title="Sessions" actions={<a className="inline-flex min-h-11 items-center font-semibold text-link underline" href={'/projects/statement?id='+p.id}>Statement CSV</a>}>
          {!p.sessions.length && <p className="text-sm">Link your own session to share its times and costs with the team.</p>}
          {p.sessions.map(s=><div className="border-b border-line py-3 text-sm" key={s.id}><strong>{s.name}</strong> · {s.status}<p>{formatDateTime(s.starts_at)} · {s.actual===null && s.planned===null?'No estimate':formatINR(s.actual??s.planned??0)}</p></div>)}
          {p.choices.length>0 && <div className="mt-4"><WorkflowForm action={action('link')} label="Link session">
            <label>Share my session with this team<NativeSelect name="booking" required defaultValue=""><option value="">Select a booking</option>{p.choices.map(s=><option key={s.id} value={s.id}>{s.name} · {formatDateTime(s.starts_at)} · {s.cost===null?'Unpriced':formatINR(s.cost)}</option>)}</NativeSelect></label>
            {p.choices.some(s=>s.cost!==null && s.cost>balance(p)) && <label className="grid-cols-[auto_1fr] items-center"><input type="checkbox" name="confirm" value="yes"/>Allow this session to exceed the remaining budget</label>}
          </WorkflowForm></div>}
        </SectionCard>
        <Ledger project={p}/>
        <SectionCard icon={<FileText />} title="Proposal">
          <p className="whitespace-pre-line text-sm">{p.proposal}</p>
          {p.lead && <details key={p.revision} className="mt-3 border-t border-line">
            <summary className="min-h-11 cursor-pointer py-3 font-semibold text-link">Edit proposal or status</summary>
            <WorkflowForm action={action('revise')} label="Save revision">
              <input name="revision" type="hidden" value={p.revision}/>
              <label>Project status<NativeSelect name="phase" defaultValue={p.phase}>
                {['draft','active','on hold','completed'].map(status=><option key={status} value={status}>{status}</option>)}
              </NativeSelect></label>
              <label>Proposal<Textarea name="proposal" minLength={20} maxLength={4000} defaultValue={p.proposal} rows={6} required/></label>
              <p>Changes are visible to your project team. Submitted applications and confirmed bookings stay unchanged.</p>
            </WorkflowForm>
          </details>}
          {p.history?.map(h=><details key={h.revision} className="text-sm">
            <summary className="min-h-11 cursor-pointer py-3 text-link">Revision {h.revision} · {h.phase} · {formatDateTime(h.changed_at)}</summary>
            <p className="whitespace-pre-line">{h.proposal}</p></details>)}
          {!!p.suggestions?.length && <h3 className="mt-3 font-semibold">Related equipment</h3>}
          {p.suggestions?.map(item=><Link className="flex min-h-11 items-center text-sm font-medium text-link underline" href={'/resources/'+item.id} key={item.id}>{item.name}</Link>)}
          {p.applications.map(a=><Link className="mt-3 flex min-h-11 items-center text-sm text-link" key={a.id} href={'/access?case='+a.id+'#application-'+a.id}>{a.name} · {a.status}</Link>)}
        </SectionCard>
      </div>
      <div className="min-w-0 space-y-5">
        {p.lead && <SectionCard icon={<Users />} id="team" title="Team and sponsorship">
          {p.people.map(person=><div key={person.id} className="my-3 space-y-2 border-b border-line pb-3 text-sm">{person.address} · {person.capacity} · {person.decision}
            {['pending','accepted'].includes(person.decision) && <WorkflowForm action={action('revoke')} label="Revoke invitation or access" danger><input type="hidden" name="invite" value={person.id}/></WorkflowForm>}
          </div>)}
          <WorkflowForm action={action('invite')} label="Invite to project">
            <p>Invitations appear in Projects for the verified email address. Members see the proposal, session times and costs. Only an active manager or campus administrator with MFA can endorse a project. Sponsorship does not authorize equipment use.</p>
            <label>Recipient email<Input type="email" name="email" required maxLength={254}/></label>
            <label>Role<NativeSelect name="capacity"><option value="collaborator">Collaborator</option><option value="supervisor">Supervisor</option></NativeSelect></label>
          </WorkflowForm>
        </SectionCard>}
        <Suspense fallback={<p role="status">Loading notebook…</p>}><Notebook project={p.id} page={page}/></Suspense>
        <SectionCard icon={<Wallet />} id="budget" title="Budget details">
          {p.lead && <WorkflowForm action={action('budget')} label="Update budget">
            <label>Budget (₹)<Input name="budget" type="number" min={0} step="0.01" defaultValue={p.budget} required/></label>
          </WorkflowForm>}
          {p.costs.map(c=><p key={c.id} className="my-3 text-sm">{c.label} · {formatINR(c.amount)}</p>)}
          {p.lead && <div className="mt-5 border-t border-line pt-4"><WorkflowForm action={action('cost')} label="Record adjustment">
            <input type="hidden" value={crypto.randomUUID()} name="key"/>
            <label>Consumable or correction<Input name="label" minLength={3} maxLength={160} required/></label>
            <label>Amount in ₹ (negative for credits)<Input name="amount" type="number" step="0.01" required/></label>
          </WorkflowForm></div>}
        </SectionCard>
      </div>
    </div>
  </>
}
