import { BookOpenText, CalendarCheck2, CheckCircle2, ExternalLink } from 'lucide-react'
import { RouteLink as Link } from '@/components/ui/route-link'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { NativeSelect } from '@/components/ui/native-select'
import { WorkflowForm } from '@/components/app/workflow-form'
import { SectionCard } from '@/components/page-header'
import { formatDate, indiaDate } from '@/lib/format'
import { notebook } from './notebook-api'
import { saveEntry } from './actions'
import { ProtocolEditor } from './protocol-editor'

type Entry = {
  id:string; kind:string; content:string; created:string; due:string|null; completed:string|null
  name:string; doi:string|null; session:string|null; canComplete:boolean
}
type Equipment = {id:string; name:string; campus:string; used:string}
type Notes = {entries:Entry[]; equipment:Equipment[]; supervisor:boolean}

export async function Notebook({project,page}:{project:string; page:number}) {
  const {data} = await notebook<Notes>('list',{project,page:String(page)})
  if (!data) return <p id="notebook" role="status">Notebook unavailable. Refresh to retry.</p>
  const entries = data.entries.slice(0,50)
  const choices = ['Milestone','Protocol',...(data.supervisor?['Feedback']:[]),...(data.equipment.length?['Publication']:[])]
  const href = (n:number) => '/projects?id='+project+'&notes='+n+'#notebook'
  return <SectionCard title="Shared notebook" icon={<BookOpenText />} id="notebook" bodyClassName="space-y-4 text-sm"
    description="Visible to accepted team members across universities.">
    <div className="divide-y divide-line rounded-lg border border-line px-3">
      {choices.map(kind => <details key={kind}>
        <summary className="cursor-pointer py-3 font-semibold text-link">Add {kind.toLowerCase()}</summary>
        <div className="pb-4">
          <WorkflowForm action={saveEntry.bind(null,project,'add')} label={'Save '+kind.toLowerCase()}>
            <input type="hidden" name="entry" value={crypto.randomUUID()}/>
            <input type="hidden" name="kind" value={kind}/>
            {kind==='Protocol' ? <ProtocolEditor key={entries.map(item=>item.id).join(',')} templates={entries.filter(e=>e.kind==='Protocol').map(e=>e.content)}/> :
              <label>{kind==='Publication'?'Publication title and authors':kind==='Feedback'?'Supervisor feedback':'Milestone description'}
                <Textarea name="content" required minLength={3} maxLength={kind==='Publication'?1600:4000}/>
              </label>}
            {kind==='Milestone' && <label>Due date (IST)<Input type="date" name="due" min={indiaDate()} max="2200-12-31" required/></label>}
            {kind==='Publication' && <>
              <label>DOI or doi.org link<Input name="doi" required maxLength={270} placeholder="10.1234/example"/></label>
              <label>Published on<Input name="published" type="date" required min="1900-01-01" max={indiaDate()}/></label>
              <label>Completed session<NativeSelect name="session" required defaultValue="">
                <option value="">Choose the instrument used</option>
                {data.equipment.map(r=><option key={r.id} value={r.id}>{r.name} · {formatDate(r.used)}</option>)}
              </NativeSelect></label>
            </>}
          </WorkflowForm>
        </div>
      </details>)}
    </div>
    {!data.equipment.length && <p className="text-ink-muted">Link a completed session to attach a DOI and generate an equipment acknowledgement.</p>}
    <ol className="divide-y divide-line">{entries.map(e=>{
      const resource = data.equipment.find(r=>r.id===e.session)
      return <li key={e.id} className="space-y-2 py-4">
        <p className="text-xs text-ink-muted"><strong className="text-ink">{e.kind}</strong> · {e.name} · {formatDate(e.created)}</p>
        <p className="whitespace-pre-wrap">{e.content}</p>
        {e.doi && <a className="inline-flex min-h-11 items-center gap-2 text-link underline" href={'https://doi.org/'+e.doi} rel="noreferrer">{e.doi}<ExternalLink className="size-4 shrink-0" aria-hidden/></a>}
        {resource && <blockquote className="rounded-lg bg-canvas p-3 select-all">We acknowledge {resource.campus} for providing access to {resource.name} on {formatDate(resource.used)} through ResourceHub.</blockquote>}
        {e.due && (e.completed ? <p className="flex items-center gap-2 text-status-approved"><CheckCircle2 aria-hidden className="size-4"/>Completed {formatDate(e.completed)}</p> :
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-medium"><CalendarCheck2 aria-hidden className="size-4 text-link"/>{e.due<indiaDate()?'Overdue':'Due'} · {formatDate(e.due)}</span>
            {e.canComplete && <WorkflowForm action={saveEntry.bind(null,project,'complete')} label="Mark complete"><input type="hidden" name="entry" value={e.id}/></WorkflowForm>}
          </div>)}
      </li>
    })}</ol>
    <div className="flex justify-between gap-2 font-semibold text-link empty:hidden">
      {page>1 && <Link className="py-3" href={href(page-1)}>Previous notes</Link>}
      {data.entries.length>50 && <Link className="py-3" href={href(page+1)}>More notes</Link>}
    </div>
  </SectionCard>
}
