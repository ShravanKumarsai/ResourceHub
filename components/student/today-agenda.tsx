import { ArrowUpRight, CalendarDays } from 'lucide-react'
import { RouteLink as Link } from '@/components/ui/route-link'
import { requireWorkspaceRole } from '@/lib/auth/workspace'
import { formatDate, formatDateTime, indiaDate } from '@/lib/format'

type Agenda = {
  offers: { id: string; name: string; until: string }[]
  applications: { id: string; name: string; kind: string; status: string; until: string }[]
  milestones: { id: string; name: string; content: string; due: string }[]
  draft_items: {kind:string; id:string; name?:string}[]
}

export async function TodayAgenda() {
  const { supabase } = await requireWorkspaceRole('student')
  const { data, error } = await supabase.rpc('today_agenda')
  const today = indiaDate()
  const agenda = data as unknown as Agenda
  if (error || !agenda) return <p role="status" className="text-sm text-ink-muted">Today’s reminders are unavailable. Check your bookings and applications directly.</p>
  const items = [
    ...agenda.offers.map(offer => ({
      label: 'Respond to offer · ' + offer.name, hint: 'By ' + formatDateTime(offer.until), href: '/student/bookings#offer-' + offer.id,
    })),
    ...agenda.applications.map(app => ({
      label: (app.status === 'correction' ? 'Correct application' : 'Renew access') + ' · ' + (app.name || app.kind),
      hint: app.status === 'correction' ? 'Changes requested' : 'Expires ' + formatDate(app.until),
      href: '/access?kind=' + app.kind + (app.status === 'correction' ? '&edit=' : '&renew=') + app.id,
    })),
    ...agenda.milestones.map(item => ({
      label: item.name + ' · ' + item.content, href: '/projects?id=' + item.id + '#notebook',
      hint: item.due === today ? 'Due today' : (item.due < today ? 'Overdue · ' : 'Due ') + formatDate(item.due),
    })),
    ...(agenda.draft_items ?? []).map(({kind,id,name}) => ({
      label: 'Resume ' + kind + ' application', hint: name || 'Private draft', href: '/access?kind=' + kind + '&resume=1&draft=' + id,
    })),
  ]
  function rows(start: number, end?: number) {
    return items.slice(start, end).map(({label, hint, href}, i) =>
      <Link key={start+i} href={href} className="group flex min-h-12 items-center gap-3 border-t border-line py-2 text-sm hover:text-link">
        <span className="min-w-0 flex-1 wrap-anywhere">{label}<span className="block text-xs text-ink-muted">{hint}</span></span>
        <ArrowUpRight aria-hidden size={18} className="motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5"/>
      </Link>)
  }
  return <section aria-label="Today" className="surface-panel px-4 py-2 sm:px-6">
    <div className="flex flex-wrap items-center gap-2 py-2">
      <CalendarDays size={18} className="text-link" aria-hidden/>
      <h2 className="font-semibold">Today</h2>
      <time className="text-sm text-ink-muted" dateTime={today}>{formatDate(today,{weekday:true,year:false})} IST</time>
      <Link className="ml-auto inline-flex min-h-11 items-center text-sm font-medium text-link hover:underline" href="/student/planner">Plan a session</Link>
    </div>
    {items.length ? rows(0,3) : <p className="pb-3 text-sm text-ink-muted">No offers, access tasks or project deadlines need attention.</p>}
    {items.length > 3 && <details><summary className="cursor-pointer py-3 text-sm font-medium text-link">Show {items.length - 3} more reminders</summary>{rows(3)}</details>}
  </section>
}
