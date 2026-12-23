import { reportTimestamp } from '@/lib/institution/report'
import type { Metadata } from 'next'
import { RouteLink as Link } from '@/components/ui/route-link'
import { ArrowLeft, Download } from 'lucide-react'
import { institutionReport } from '@/lib/institution/report-queries'

export const metadata: Metadata = { title: 'Institution reports' }

function percent(value: number, count: number) {
  return count ? Math.round(value * 100 / count) + '%' : '—'
}

export default async function Reports({ searchParams }: {
  searchParams: Promise<{ days?: string | string[] }>
}) {
  const report = await institutionReport((await searchParams).days)
  const back = <Link href="/institution/dashboard" className="inline-flex items-center gap-2 text-sm font-semibold text-teal">
    <ArrowLeft size={16} aria-hidden /> Overview
  </Link>
  if (!report) return <div className="space-y-5">{back}
    <h1 className="text-2xl font-semibold">Report unavailable</h1>
    <p role="alert">We couldn’t load all records. Reload the page to try again.</p>
  </div>

  const { window, total, rows } = report
  const metrics = [
    ['Bookings', total.bookings, 'All statuses'],
    ['Reserved hours', total.hours.toFixed(1), 'Approved, in use and completed'],
    ['Completion rate', percent(total.completed, total.bookings), total.completed + ' completed'],
    ['Cancellation rate', percent(total.cancelled, total.bookings), total.cancelled + ' cancelled'],
    ['Incidents', total.incidents, total.unresolved + ' still open'],
  ]
  return (
    <div className="min-w-0 space-y-6">
      {back}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow">Institution reports</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Equipment usage</h1>
        </div>
        <a href={'/institution/reports/download?days=' + window.days} download
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-navy px-5 text-sm font-medium text-white hover:bg-teal">
          <Download size={16} aria-hidden /> Download CSV
        </a>
      </header>
      <nav aria-label="Reporting period" className="flex flex-wrap gap-2">
        {[7, 30, 90].map(days => <Link key={days} href={'/institution/reports?days=' + days} prefetch={false}
          aria-current={days === window.days ? 'page' : undefined}
          className="inline-flex min-h-11 items-center rounded-full border border-line px-4 text-sm font-semibold hover:bg-teal-soft aria-[current=page]:bg-teal aria-[current=page]:text-white">
          {days} days
        </Link>)}
      </nav>
      <p className="text-sm text-ink-muted">
        {reportTimestamp(window.from).slice(0, 10)} through {reportTimestamp(window.until).slice(0, 16)} IST.
        Includes bookings scheduled to start in this period and incidents filed during it. Rates use all included bookings.
      </p>
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {metrics.map(([label, value, detail]) => <div key={label} className="surface-panel p-4">
          <dt className="text-sm text-ink-muted">{label}</dt>
          <dd className="my-2 text-3xl font-semibold tabular-nums">{value}</dd>
          <dd className="text-xs text-ink-muted">{detail}</dd>
        </div>)}
      </dl>
      <section className="surface-panel p-5">
        <h2 className="text-lg font-semibold">Activity by resource</h2>
        <p className="my-2 text-sm text-ink-muted">Reserved hours reflect scheduled time. Restricted resources are grouped together.</p>
        {!rows.length ? <p className="mt-6 text-sm">No bookings or incidents in this period.</p> :
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Resource activity table">
            <table className="w-full text-right text-sm tabular-nums">
              <thead><tr className="text-ink-muted">
                {['Resource', 'Hours', 'Bookings', 'Completed', 'Cancelled', 'Incidents', 'Open'].map(title =>
                  <th scope="col" key={title} className="px-3 py-4 font-medium first:pl-0 first:text-left">{title}</th>)}
              </tr></thead>
              <tbody>{rows.map((row, i) =>
                <tr key={i} className="border-t border-line">
                  <th scope="row" className="min-w-40 max-w-72 py-4 pr-4 text-left font-medium wrap-anywhere">
                    {row.name}<span className="block text-xs font-normal text-ink-muted">{row.location}</span>
                  </th>
                  {[row.hours.toFixed(1), row.bookings, row.completed, row.cancelled, row.incidents, row.unresolved]
                    .map((value, index) => <td key={index} className="px-3 py-4">{value}</td>)}
                </tr>)}</tbody>
            </table>
          </div>}
      </section>
    </div>
  )
}
