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

  const { window, total, rows, assets, delivery } = report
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
        Includes overlapping bookings and incidents filed during this period. Durations stop at the period boundaries. Rates use all included bookings.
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
      <section className="surface-panel space-y-3 p-5">
        <h2 className="text-lg font-semibold">Use and unmet demand</h2>
        <p className="text-sm leading-6 text-ink-muted">For currently listed equipment, use runs from checkout to handback.
          Utilization counts use during current campus hours, excluding maintenance and repairs.
          Inspection measures time from handback to confirmation for returns confirmed this period.</p>
        <p className="text-sm leading-6 text-ink-muted">Queue outcomes cover requests made this period.
          Claim rate counts accepted and expired offers. Wait measures time to acceptance or expiry.
          We hide queue and repair recovery figures until each group includes five students.</p>
        {!assets.length ? <p className="text-sm">No listed equipment in this period.</p> :
          <div className="overflow-x-auto" role="region" aria-label="Operational measurements" tabIndex={0}>
            <table className="w-full text-right text-sm tabular-nums">
              <thead><tr>{['Resource','Use (h)','Serviceable (h)','Utilization','Repair (h)','Inspection (min)','Uncollected','Wait (min)','Expired requests','Claim rate','Auto moves'].map(title =>
                <th key={title} className="min-w-24 px-3 py-4 font-medium first:pl-0 first:text-left" scope="col">{title}</th>)}</tr></thead>
              <tbody>{assets.map(asset => <tr key={asset.id} className="border-t border-line">
                <th scope="row" className="min-w-40 py-4 pr-4 text-left font-medium wrap-anywhere">{asset.name}
                  <span className="block text-xs text-ink-muted">{asset.location}</span>
                </th>
                {[asset.actual.toFixed(1), asset.service.toFixed(1), percent(asset.occupied, asset.service),
                  asset.repairs.toFixed(1), asset.inspection?.toFixed(1), asset.uncollected,
                  asset.elapsed?.toFixed(1), asset.lost, percent(asset.claims ?? 0, asset.decisions ?? 0), asset.recovered]
                  .map((value, i) => <td key={i} className="px-3 py-4">{value ?? '—'}</td>)}
              </tr>)}</tbody>
            </table>
          </div>}
      </section>
      <section className="surface-panel space-y-3 p-5">
        <h2 className="text-lg font-semibold">Notification delivery</h2>
        <p className="text-sm leading-6 text-ink-muted">Includes older jobs still queued. Accepted means the provider took the request.
          Delivery receipts and bounces are unavailable. Confirm arrival in a test inbox.</p>
        {!delivery.length && <p className="text-sm">No delivery jobs recorded for this period.</p>}
        {delivery.map(job => <div className="border-t border-line pt-3 text-sm leading-6" key={job.channel}>
          <h3 className="font-semibold capitalize">{job.channel}</h3>
          <p>{job.accepted} accepted · {job.failed} failed · {job.skipped} skipped · {job.queued} queued
            {job.queued > 0 && ' · ' + job.attempted + ' attempted · oldest ' + Math.ceil(job.oldest ?? 0) + ' min'}</p>
          {(job.failed > 0 || job.delayed > 0) && <p role="status" className="text-status-rejected">
            {job.delayed > 0 && job.delayed + ' waiting-list alerts delayed over two minutes. '}
            Review provider configuration and worker logs before retrying.</p>}
        </div>)}
      </section>
    </div>
  )
}
