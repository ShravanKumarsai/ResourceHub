'use client'

import { RouteLink as Link } from '@/components/ui/route-link'
import { useRef, useState } from 'react'
import { OfflineBooking } from './offline-booking'
import { toast } from 'sonner'
import { Copy, CalendarClock, Download } from 'lucide-react'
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
  const [offlineId, setOfflineId] = useState('')
  const swipe = useRef<{ x: number; y: number; id: string } | null>(null)
  const eligible = (b: Booking) => role === 'student' && b.status === 'approved' && !b.expired && !b.underRepair && !b.disruptedAt
  const selected = bookings.find(b => b.id === offlineId && eligible(b))
  return (
    <>
    <ul className="divide-line-muted divide-y">
      {bookings.map((b) => {
        const resourceName = resourceNameMap[b.resourceId] ?? 'Unknown resource'
        return (
          <li id={`booking-${b.id}`} key={b.id}
            onTouchStart={event => {
              swipe.current = null
              if (!eligible(b) || event.touches.length !== 1 || (event.target as HTMLElement).closest('button, a, input, select, textarea')) return
              const { clientX: x, clientY: y } = event.touches[0]
              swipe.current = { x, y, id: b.id }
            }}
            onTouchCancel={() => { swipe.current = null }}
            onTouchEnd={event => {
              const start = swipe.current
              swipe.current = null
              if (start?.id !== b.id || !eligible(b) || event.touches.length) return
              const { clientX: x, clientY: y } = event.changedTouches[0]
              if (start.x - x > 75 && Math.abs(start.y - y) < 30) setOfflineId(b.id)
            }}
            className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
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
              {eligible(b) && <button type="button" onClick={() => setOfflineId(b.id)}
                className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-link hover:underline">
                <Download size={15} aria-hidden /> Save offline
                <span className="text-xs text-ink-muted sm:hidden" aria-hidden>or swipe left</span>
              </button>}
            </div>
            {renderActions ? <div className="flex flex-wrap items-center gap-2 wrap-anywhere sm:max-w-[45%] sm:justify-end">{renderActions(b)}</div> : null}
          </li>
        )
      })}
    </ul>
    {selected && <OfflineBooking booking={selected} resource={resourceNameMap[selected.resourceId] ?? 'Unknown resource'}
      close={() => setOfflineId('')} />}
    </>
  )
}
