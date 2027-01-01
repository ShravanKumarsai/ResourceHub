import { AlarmClock, ArrowRight } from 'lucide-react'
import { RouteLink as Link } from '@/components/ui/route-link'
import { formatDate, formatDateTime, indiaDate } from '@/lib/format'
import { dayAfter } from '@/lib/resources/schedule'
import { loadWorkshop } from './desk'
import type { LabUnit } from './lab-map'

export async function LabAlerts() {
  const units = await loadWorkshop<LabUnit[]>('lab_overview')
  if (!units) return <p className="text-sm text-ink-muted">Workshop alerts unavailable. <Link href="/equipment" className="text-link underline">Check equipment</Link></p>
  const today = indiaDate()
  const horizon = dayAfter(today, 30)
  const alerts = units.flatMap(r => {
    const tasks: { rank: number; label: string; href: string }[] = []
    const service = '/equipment?id=' + r.id
    if (r.status === 'submitted') tasks.push({rank: 1, label: 'Check the service report', href: service})
    if (r.status === 'open') {
      const overdue = r.due_at && Date.parse(r.due_at) <= Date.now()
      tasks.push({
        rank: overdue ? 0 : r.unassigned ? 1 : 3,
        label: r.unassigned ? 'Assign a technician' : r.due_at ? (overdue ? 'Report overdue · ' : 'Report due · ') + formatDateTime(r.due_at) : 'Set a report deadline',
        href: service,
      })
    }
    if (r.due && r.due <= horizon) {
      const expired = r.due < today
      tasks.push({rank: expired ? 0 : 2, label: (expired ? 'Clearance expired · ' : 'Calibration due · ') + formatDate(r.due), href: '/owner/lab?resource=' + r.id})
    }
    if (r.deliveries) tasks.push({rank: 4, label: r.deliveries + ' approved supply requests', href: service + '#supplies'})
    if (r.low) tasks.push({rank: 5, label: r.low + ' low stock ' + (r.low === 1 ? 'item' : 'items'), href: service + '#stock'})
    return tasks.map(t => ({ ...t, name: r.name, campus: r.campus }))
  }).sort((a,b) => a.rank - b.rank)
  if (!alerts.length) return null
  return <details open={alerts.some(row => row.rank === 0)} className="mt-3 border-t border-line pt-2 text-sm">
    <summary className="cursor-pointer py-3 font-semibold"><AlarmClock aria-hidden className="mr-2 inline size-4 text-link"/>Workshop alerts ({alerts.length})</summary>
    <ul className="divide-y divide-line">
      {alerts.map(row => <li key={row.href + row.label}>
        <Link href={row.href} className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 py-3 wrap-anywhere hover:text-link">
          <span className="min-w-0 flex-1 basis-40">{row.name} · {row.campus}</span>
          <strong className={row.rank === 0 ? 'text-status-rejected' : 'text-link'}>{row.label}</strong>
          <ArrowRight className="size-4 shrink-0" aria-hidden/>
        </Link>
      </li>)}
    </ul>
  </details>
}
