'use client'

import { RouteLink as Link } from '@/components/ui/route-link'
import { OfflineBooking } from './offline-booking'
import { toast } from 'sonner'
import { Copy, CalendarClock } from 'lucide-react'
import { BookingStatusBadge } from '@/components/status-badge'
import { formatDate } from '@/lib/format'
import type { Booking, Role } from '@/lib/types'

export function BookingList<T extends Booking>({
  bookings,
  role,
  renderActions,
  showRequester = false,
  resourceNameMap = {},
}: {
  bookings: T[]
  role: Role
  renderActions?: (booking: T) => React.ReactNode
  showRequester?: boolean
  resourceNameMap?: Record<string, string>
}) {
  return (
    <ul className="divide-line-muted divide-y">
      {bookings.map((b) => {
        const resourceName = resourceNameMap[b.resourceId] ?? 'Unknown resource'
        return (
          <li id={`booking-${b.id}`} key={b.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
            <div className="bg-surface text-navy flex h-12 w-14 shrink-0 flex-col items-center justify-center rounded-md">
              <span className="text-[11px] leading-3 font-medium uppercase">
                {formatDate(b.date, { year: false }).split(' ')[1]}
              </span>
              <span className="text-lg leading-5 font-semibold">{formatDate(b.date, { year: false }).split(' ')[0]}</span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Link
                  href={role === 'student' ? `/student/explore/${b.resourceId}` : `/owner/resources/${b.resourceId}`}
                  className="hover:text-teal truncate text-sm font-semibold"
                >
                  {resourceName}
                </Link>
                {b.inspectionPending ? (
                  <Link href={role === 'student' ? '/student/handover' : `/owner/handover?bookingId=${b.id}`} className="rounded-md bg-status-pending-bg px-2 py-1 text-xs font-medium text-status-pending underline">
                    Return submitted · Awaiting inspection
                  </Link>
                ) : b.expired ? (
                  <span className="rounded-md bg-surface px-2 py-1 text-xs font-medium text-ink-muted">
                    {b.status === 'pending' ? 'Request expired' : 'Missed collection'}
                  </span>
                ) : <BookingStatusBadge status={b.status} />}
              </div>
              <p className="text-ink-muted mt-1 flex flex-wrap items-center gap-x-3 text-[13px]">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarClock className="size-3.5" aria-hidden="true" />
                  {formatDate(b.date, { weekday: true })}, {b.start}–{b.end} IST
                </span>
                <button type="button" className="inline-flex min-h-10 items-center gap-1 font-mono hover:text-teal"
                  aria-label={`Copy full booking ID ${b.id}`} title="Copy full booking ID" onClick={async () => {
                    try { await navigator.clipboard.writeText(b.id); toast.success('Booking ID copied') }
                    catch { window.prompt('Copy this booking ID', b.id) }
                  }}>
                  <span aria-hidden>{b.id.slice(0,8)}</span><span className="sr-only">{b.id}</span><Copy className="size-3.5" aria-hidden />
                </button>
                {showRequester ? <span>{b.requesterName}</span> : null}
              </p>
              {role === 'student' && b.status === 'approved' && !b.disruptedAt && !b.underRepair &&
                <details><summary className="cursor-pointer py-3 text-sm font-medium text-link">Save offline</summary>
                  <OfflineBooking booking={b} name={resourceName} />
                </details>}
            </div>
            {renderActions ? <div className="flex flex-wrap items-center gap-2 wrap-anywhere sm:max-w-[45%] sm:justify-end">{renderActions(b)}</div> : null}
          </li>
        )
      })}
    </ul>
  )
}
