import { requireInstitutionAdmin } from '@/lib/auth/institution-admin'
import { formatINR } from '@/lib/format'
import { SectionCard } from '@/components/page-header'
type Impact = {
  projects: number
  hours: number
  savings: number | null
  fairness: { people: number; share: number | null; repeat: number }
  service: { cost: number; orders: number }
  demand: { id: string; name: string; n: number; people: number }[]
  heat: { d: number; hr: number; used: number }[]
}
const daysOfWeek = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
export async function ImpactReport({ days }: { days: number }) {
  const { supabase, institution } = await requireInstitutionAdmin()
  const { data, error } = await supabase.rpc('campus_impact', { p_campus: institution.id, p_days: days })
  if (error || !data) return <p role="alert">Campus impact metrics unavailable.</p>
  const { projects, hours, savings, fairness, service, demand, heat } = data as unknown as Impact
  const peak = Math.max(...heat.map((x) => x.used), 1)
  const slots = Array.from({ length: 24 }, (_, i) => i)
  return (
    <>
      <div className="grid gap-4 md:grid-cols-3">
        <SectionCard title="Research impact">
          <strong>
            {projects} linked projects · {hours} hours
          </strong>
          <p className="mt-2 text-sm">
            {savings === null ? 'No priced usage' : formatINR(savings) + ' estimated savings'} · Current list price
            less booked rate for hours in custody.
          </p>
        </SectionCard>
        <SectionCard title="Allocation">
          <strong>{fairness.people} borrowers</strong>
          <p className="mt-2 text-sm">
            {fairness.share === null
              ? 'No allocation yet'
              : fairness.share + '% of confirmed sessions went to the most frequent borrower'}
            . {fairness.repeat} people missed at least two collections. Review context before changing limits.
          </p>
        </SectionCard>
        <SectionCard title="Service history">
          <strong>
            {service.orders} cleared orders · {formatINR(service.cost)}
          </strong>
          <p className="mt-2 text-sm">Accepted technician costs. See repair downtime by instrument below.</p>
        </SectionCard>
      </div>
      <SectionCard
        title="Equipment hours by weekday"
        description="Time in custody across all equipment, grouped by hour in IST. Darker cells indicate more use."
      >
        {!heat.length ? (
          <p>No checkouts in this period.</p>
        ) : (
          <div className="overflow-auto" role="region" aria-label="Hourly utilization" tabIndex={0}>
            <table className="w-full border-separate border-spacing-1 text-center text-xs tabular-nums">
              <thead>
                <tr>
                  <th scope="col">Day</th>
                  {slots.map((h) => (
                    <th key={h} scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {daysOfWeek.map((day, i) => (
                  <tr key={day}>
                    <th scope="row">{day}</th>
                    {slots.map((h) => {
                      const used = heat.find((b) => b.hr === h && b.d === i + 1)?.used ?? 0
                      return (
                        <td
                          key={h}
                          className={
                            'min-w-10 rounded py-2 ' +
                            (used > peak * 0.65
                              ? 'bg-link text-white'
                              : used > peak * 0.3
                                ? 'bg-action text-ink'
                                : used
                                  ? 'bg-teal-soft'
                                  : 'bg-surface')
                          }
                        >
                          {used || '–'}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
      <SectionCard
        title="Unmet demand"
        description="Waiting and expired requests, projected over 30 days at the observed daily rate. Excludes withdrawn and accepted offers."
      >
        {!demand.length ? (
          <p>No outstanding demand recorded.</p>
        ) : (
          demand.map((d) => (
            <div className="flex flex-wrap justify-between gap-2 border-b border-line py-3 text-sm" key={d.id}>
              <strong>{d.name}</strong>
              <span>
                {d.n} requests · {d.people} people · ~{Math.round((30 * d.n) / days)} per month
              </span>
              <span className="font-semibold text-link">
                {d.people >= 3 && (30 * d.n) / days >= 10
                  ? 'Compare extended hours with another unit'
                  : 'Monitor next period'}
              </span>
            </div>
          ))
        )}
      </SectionCard>
    </>
  )
}
