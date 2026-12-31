import { ChartNoAxesCombined, Wrench, Hourglass } from 'lucide-react'
import { requireInstitutionAdmin } from '@/lib/auth/institution-admin'
import { formatINR } from '@/lib/format'
import { SectionCard } from '@/components/page-header'
import { impact } from './impact-api'

type CampusMetrics = {
  hours: number; savings: number; unpriced: number; projects: number; projectHours: number; outputs: number
  heatmap: { weekday: number; hour_of_day: number; usage: number }[]
  demand: { name: string; requests: number; people: number; projected: number }[]
  awards: { people: number; sessions: number; largestShare: number | null }
  missed: number
  service: { jobs: number; cost: number; downtime: number }
}

function Heatmap({ cells }: { cells: CampusMetrics['heatmap'] }) {
  const times = new Map(cells.map(cell => [(cell.weekday - 1) * 24 + cell.hour_of_day, cell.usage]))
  const highest = Math.max(0, ...times.values())
  if (!highest) return <p>No checkout hours recorded in this period.</p>
  const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
  return <div tabIndex={0} className="max-w-full overflow-x-auto rounded-md" role="region" aria-label="Hourly usage table">
    <table className="w-full border-separate border-spacing-1 text-center text-xs tabular-nums">
      <caption className="pb-3 text-left text-sm">Total hours in custody by start of hour in IST. Darker cells show more usage.</caption>
      <thead><tr><th scope="col">Hour</th>{weekdays.map(day => <th key={day} scope="col">{day}</th>)}</tr></thead>
      <tbody>{Array.from({ length: 24 }, (_, hour) => <tr key={hour}>
        <th scope="row">{String(hour).padStart(2, '0')}:00</th>
        {weekdays.map((day, index) => {
          const value = times.get(index * 24 + hour) ?? 0
          const level = value / highest
          const color = level > 0.75 ? 'bg-orange-900 text-white' : level > 0.5 ? 'bg-orange-300 text-black'
            : level > 0.25 ? 'bg-orange-200 text-black' : level ? 'bg-orange-100 text-black' : 'bg-surface text-ink-muted'
          return <td key={day} className={'min-w-12 rounded p-1.5 ' + color}>{value}</td>
        })}
      </tr>)}</tbody>
    </table>
  </div>
}

export async function CampusImpact({ days }: { days: number }) {
  const { institution } = await requireInstitutionAdmin()
  const { data } = await impact<CampusMetrics>(institution.id, days)
  if (!data) return <p role="alert">Campus impact metrics could not load. Reload to try again.</p>
  const { awards, service } = data
  const mostRequests = Math.max(1, ...data.demand.map(row => row.requests))
  return <div className="grid min-w-0 items-start gap-5 wrap-anywhere lg:grid-cols-2">
    <SectionCard icon={<ChartNoAxesCombined />} title="Research impact">
      <p className="text-xl font-semibold tabular-nums">{data.projectHours} of {data.hours} hours linked to research</p>
      {data.hours > 0 && <progress aria-label="Hours linked to research" max={data.hours} value={data.projectHours} className="my-2 h-2 w-full accent-action"/>}
      <p className="mt-1 text-sm">{data.projects} projects · {data.outputs} publications and outcomes</p>
      <p className="mt-4 font-semibold">{formatINR(data.savings)} estimated savings</p>
      <p className="mt-1 text-sm text-ink-muted">Positive differences between current list and booked rates for hours in custody. Excludes {data.unpriced} unpriced sessions.</p>
      <details className="mt-4 border-t border-line">
        <summary className="cursor-pointer py-3 font-semibold text-link">Hourly usage heatmap</summary>
        <Heatmap cells={data.heatmap}/>
      </details>
    </SectionCard>
    <SectionCard icon={<Wrench />} title="Allocation and maintenance">
      <p className="font-semibold">{awards.sessions} bookings awarded to {awards.people} people</p>
      {awards.largestShare !== null && <p className="text-sm">Largest individual share by booking count · {awards.largestShare}%</p>}
      <p className="text-sm">{data.missed} missed collections recorded</p>
      <p className="mt-4 font-semibold">{formatINR(service.cost)} across {service.jobs} accepted service orders</p>
      <p className="text-sm">{service.downtime} equipment hours in service, including open orders</p>
    </SectionCard>
    <SectionCard className="lg:col-span-2" icon={<Hourglass />} title="Unmet demand" description="Top 20 instruments by waiting and expired requests created in this period. Monthly estimates scale the observed rate to 30 days.">
      {!data.demand.length && <p>No outstanding demand recorded.</p>}
      <ul className="divide-y divide-line">{data.demand.map((row, i) => <li key={i} className="py-3 text-sm">
        <div className="mb-2 grid items-center gap-2 sm:grid-cols-2">
          <strong>{row.name}</strong>
          <progress className="h-2 w-full accent-action" aria-label={row.name + ' requests relative to busiest instrument'} value={row.requests} max={mostRequests}/>
        </div>
        <p>{row.requests} requests from {row.people} people · {row.projected} projected in 30 days</p>
        {row.people >= 3 && row.projected >= 10 && <p className="font-medium text-link">Compare extending lab hours with adding equipment capacity.</p>}
      </li>)}</ul>
    </SectionCard>
  </div>
}
