import { Inbox, LifeBuoy } from 'lucide-react'
import { ToolWorkspace } from '@/components/app/tool-workspace'
import { PageHeader, SectionCard } from '@/components/page-header'
import { RouteLink as Link } from '@/components/ui/route-link'
import { buttonVariants } from '@/components/ui/button'
import { requireAuthenticatedUser } from '@/lib/auth/server'
import { isUuid } from '@/lib/auth/access'
import { formatDateTime } from '@/lib/format'
import { Composer } from './composer'

type Ticket = {
  id: string
  revision: number
  subject: string
  state: 'waiting' | 'closed' | 'answered'
  updated: string
  campus: string | null
}
type Snapshot = {
  campuses: {id: string; name: string}[]
  staff: boolean
  tickets: Ticket[]
  ticket: (Ticket & {messages: {body: string; sent: string; staff: boolean}[]}) | null
  total: number
  page: number
}

const states = { waiting: 'Waiting for support', answered: 'Support replied', closed: 'Closed' }
const hint = 'text-sm leading-6 text-ink-muted'
export const metadata = { title: 'Support', robots: {index:false} }

export default async function Support({ searchParams }: {searchParams: Promise<Record<string,string | string[] | undefined>>}) {
  const {supabase} = await requireAuthenticatedUser()
  const params = await searchParams
  const staff = params.view === 'staff'
  const closed = params.state === 'closed'
  const requested = Number(params.page)
  const page = Number.isSafeInteger(requested) ? Math.min(999999, Math.max(1, requested)) : 1
  const id = isUuid(params.id) ? params.id : ''
  const {data, error} = await supabase.rpc('support_snapshot', {p_data: {
    id, page, view: staff ? 'staff' : 'own', state: closed ? 'closed' : 'active',
  }})
  const result = error ? null : data as unknown as Snapshot | null
  const ticket = result?.ticket
  const href = (archive: boolean, n = 1) => '/support?view=' + (staff ? 'staff' : 'own') +
    '&state=' + (archive ? 'closed' : 'active') + '&page=' + n
  const denied = staff && !result?.staff
  return <ToolWorkspace area="Support" links={<>
    <Link href="/support" aria-current={!staff ? 'page' : undefined}>My tickets</Link>
    {result?.staff && <Link href="/support?view=staff" aria-current={staff ? 'page' : undefined}>Staff queue</Link>}
    <Link href="/demo">Getting started</Link>
    <Link href="/status">Service status</Link>
  </>}>
    <PageHeader title={staff ? 'Staff queue' : 'Support'} description={staff ?
      'Reply to requests assigned to your team. Waiting tickets appear oldest first.' :
      'Check here for replies. For urgent safety issues, stop using the equipment and contact the lab directly.'}
      actions={!staff && <Link href="/support#conversation" className={buttonVariants()}>New ticket</Link>}/>
    {!result || denied ? <p role="alert">{denied ? 'Staff access requires a current assignment and two-step verification.' :
      'Support is temporarily unavailable. Refresh to try again.'}</p> :
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <SectionCard icon={<Inbox/>} title={(closed ? 'Closed' : 'Active') + ' (' + result.total + ')'}
        actions={<Link className="inline-flex min-h-11 items-center text-sm font-medium text-link underline" href={href(!closed)}>{closed ? 'View active' : 'View closed'}</Link>}
        bodyClassName="divide-y divide-line px-4 py-2">
        {!result.tickets.length && <p className={hint+' py-4'}>No {closed ? 'closed' : 'active'} tickets.</p>}
        {result.tickets.map(item => <Link key={item.id} aria-current={id === item.id ? 'page' : undefined}
          href={href(closed,result.page)+'&id='+item.id+'#conversation'}
          className="block py-4 text-sm hover:text-link aria-current:border-l-4 aria-current:border-action aria-current:pl-3">
          <strong>{item.subject}</strong>
          <span className="mt-1 block text-ink-muted">{item.campus || 'ResourceHub'} · {formatDateTime(item.updated)}</span>
          <span className="mt-1 block font-medium text-link">{states[item.state]}</span>
        </Link>)}
        {result.total > 12 && <nav aria-label="Ticket pages" className="flex flex-wrap gap-4 py-4 font-medium text-link">
          {result.page>1 && <Link href={href(closed,result.page-1)}>Previous</Link>}
          <span>{result.page} / {Math.ceil(result.total/12)}</span>
          {result.page*12 < result.total && <Link href={href(closed,result.page+1)}>Next</Link>}
        </nav>}
      </SectionCard>
      <SectionCard id="conversation" title={ticket?.subject || (id || staff ? 'Conversation' : 'New ticket')} icon={<LifeBuoy/>}
        description={ticket ? (ticket.campus || 'ResourceHub')+' · '+states[ticket.state] : undefined} bodyClassName="space-y-5">
        {ticket && <ol className="space-y-3">
          {ticket.messages.map((message,index) => <li key={index} className={'rounded-xl p-4 text-sm '+(message.staff ? 'bg-teal-soft' : 'bg-canvas')}>
            <p className="mb-1 text-xs text-ink-muted">{message.staff ? 'Support team' : 'Requester'} · {formatDateTime(message.sent)}</p>
            <p className="whitespace-pre-wrap leading-6">{message.body}</p>
          </li>)}
        </ol>}
        {ticket || (!id && !staff) ? <Composer key={ticket ? ticket.id+ticket.revision : 'create'}
          staff={staff} campuses={result.campuses} ticket={ticket ?? undefined}/> :
          <p className={hint}>{id ? 'This conversation is unavailable.' : 'Select a ticket to read and reply.'}</p>}
      </SectionCard>
    </div>}
  </ToolWorkspace>
}
