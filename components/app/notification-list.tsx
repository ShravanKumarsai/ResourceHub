'use client'

import { useRef, useState } from 'react'
import { RouteLink as Link } from '@/components/ui/route-link'
import { Check, LoaderCircle, X } from 'lucide-react'
import { ProgressButton } from '@/components/app/action-progress'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { createClient } from '@/lib/supabase/client'
import type { Json } from '@/lib/supabase/database.types'
import { getInboxPage } from '@/lib/notifications/inbox'
import { isUuid } from '@/lib/auth/access'

const messageDate = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
})

type JsonObject = { [key: string]: Json | undefined }

function isJsonObject(value: Json | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function stringValue(value: Json | undefined) {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
    ? String(value)
    : null
}

function stringList(value: Json | undefined) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function HandoverNotificationDetails({ details, recipientId }: { details: Json; recipientId: string }) {
  if (!isJsonObject(details)) return null

  const isHandover = details.type === 'handover_summary'
  const student = details.studentId === recipientId
  if (details.url === '/student/bookings') {
    return <Link href="/student/bookings" className="mt-2 inline-flex min-h-11 items-center text-sm font-medium underline">Review booking options</Link>
  }
  if (details.type === 'planner_match') {
    return <Link href="/student/planner" className="mt-2 inline-flex text-sm font-medium underline">Recheck opening in planner</Link>
  }
  if (details.url === '/owner/incidents' || details.url === '/institution/incidents') {
    return <Link href={details.url} className="mt-2 inline-flex text-sm font-medium underline">Review incidents</Link>
  }
  if (typeof details.url === 'string') {
    const match = /^\/(equipment|training)\?id=([^&]+)$/.exec(details.url)
    if (match && isUuid(match[2])) {
      return <Link href={'/' + match[1] + '?id=' + match[2]} className="mt-2 inline-flex text-sm font-medium underline">
        {match[1] === 'equipment' ? 'Review service record' : 'Review safety procedure'}
      </Link>
    }
  }
  if (details.type === 'help_ticket' && isUuid(details.ticket)) {
    return <Link href={'/support?id=' + details.ticket + '#conversation'} className="mt-2 inline-flex min-h-11 items-center text-sm font-medium underline">Read support response</Link>
  }
  if (details.type === 'campus_access') {
    const href = isUuid(details.applicationId) ? '/access?case=' + details.applicationId : '/access'
    return <Link href={href} className="mt-2 inline-flex text-sm font-medium underline">View application</Link>
  }
  if (details.type === 'access_review') {
    const href = details.url === '/owner/requests' ? '/owner/requests' : '/student/bookings'
    return <Link href={href} className="mt-2 inline-flex text-sm font-medium underline">Review booking access</Link>
  }
  if (details.type === 'handover_review') {
    return <Link href={details.student ? '/student/incidents' : '/owner/incidents'} className="mt-2 inline-flex text-sm font-medium underline">View incident</Link>
  }
  if (details.type === 'slot_offer') {
    return <Link href="/student/bookings" className="mt-2 inline-flex text-sm font-medium underline">Check waiting-list offer</Link>
  }
  if (details.type === 'booking_appeal') {
    return <Link href="/institution/incidents" className="mt-2 inline-flex text-sm font-medium underline">Review appeal</Link>
  }
  if (details.type === 'collection_shift') {
    return <Link href="/owner/handover" className="mt-2 inline-flex text-sm font-medium underline">Review collections</Link>
  }
  if (details.type === 'booking_moved') {
    return <Link href="/owner/requests" className="mt-2 inline-flex text-sm font-medium underline">View requests</Link>
  }
  if (details.type === 'repair_update') {
    return <Link href="/student/bookings" className="mt-2 inline-flex text-sm font-medium underline">View my bookings</Link>
  }
  if (details.type === 'manager_inspection') {
    return <Link href="/student/handover" className="mt-2 inline-flex text-sm font-medium underline">View collection and return</Link>
  }
  if (details.type === 'checkout_request' && isUuid(details.bookingId)) {
    return <Link href={`/owner/handover?bookingId=${details.bookingId}`} className="mt-2 inline-flex text-sm font-medium underline">Review checkout</Link>
  }
  if (!isHandover && details.type !== 'late_return') return null
  const bookingId = details.bookingId
  const studentId = details.studentId
  const checkOut = isHandover && isJsonObject(details.checkOut) ? details.checkOut : null
  const checkIn = isHandover && isJsonObject(details.checkIn) ? details.checkIn : null
  const fields: Array<[string, Json | undefined]> = isHandover
    ? [
        ['Student', details.studentName],
        ['Student identifier', details.studentId],
        ['Institution', details.institutionName],
        ['Resource', details.resourceName],
        ['Resource identifier', details.resourceId],
        ['Booking reference', details.bookingId],
        ['Scheduled start', details.scheduledStart],
        ['Scheduled end', details.scheduledEnd],
        ['Checked out', details.checkedOutAt],
        ['Checked in', details.checkedInAt],
        ['Usage duration (seconds)', details.usageDurationSeconds],
        ['Return status', details.returnedOnTime ? 'On time' : 'Late'],
        ['Institution timezone', details.timezone],
      ]
    : [
        ['Student', details.studentName],
        ['Student identifier', details.studentId],
        ['Resource', details.resourceName],
        ['Resource identifier', details.resourceId],
        ['Booking reference', details.bookingId],
        ['Scheduled deadline', details.scheduledDeadline],
        ['Flag generated', details.flaggedAt],
        ['Check-in status', details.checkInStatus],
        ['Previous late flags', details.previousLateFlags],
        ['Attention threshold', details.lateFlagThreshold],
        ['Institution timezone', details.timezone],
      ]

  return (
    <details className="mt-3 rounded-lg border bg-card p-3">
      <summary className="cursor-pointer text-sm font-medium text-primary">
        {isHandover ? 'Handover summary' : 'Late return details'}
      </summary>
      <dl className="mt-3 grid gap-x-4 gap-y-2 text-xs sm:grid-cols-2">
        {fields.map(([label, value]) => {
          const raw = stringValue(value)
          const text = raw && /^\d{4}-\d{2}-\d{2}T/.test(raw) && Number.isFinite(Date.parse(raw))
            ? messageDate.format(new Date(raw)) + ' IST' : raw
          return text ? (
            <div key={label}>
              <dt className="text-ink-muted">{label}</dt>
              <dd className="text-ink break-words font-medium">{text}</dd>
            </div>
          ) : null
        })}
      </dl>
      {checkOut || checkIn ? (
        <div className="mt-3 grid gap-3 border-t border-line-muted pt-3 sm:grid-cols-2">
          {[['Collection', checkOut], ['Return', checkIn]].map(([label, report]) => {
            if (typeof label !== 'string' || !isJsonObject(report as Json | undefined)) return null
            const value = report as JsonObject
            return (
              <section key={label} className="text-xs">
                <h3 className="font-semibold">{label} condition</h3>
                <p className="text-ink-muted mt-1">
                  Condition: {stringValue(value.rating) ?? 'Not recorded'}
                </p>
                <p className="text-ink-muted mt-1">
                  Checklist: {stringList(value.checklist).join(', ') || 'None'}
                </p>
                {stringValue(value.comments) ? (
                  <p className="text-ink-muted mt-1 whitespace-pre-wrap">
                    Comments: {stringValue(value.comments)}
                  </p>
                ) : null}
                {stringList(value.evidence).length ? (
                  <p className="text-ink-muted mt-1">
                    Evidence: {stringList(value.evidence).length} private attachment(s) stored with the handover.
                  </p>
                ) : null}
              </section>
            )
          })}
        </div>
      ) : null}
      {student ? <Link href="/student/handover" className="mt-2 inline-flex underline">View collection and return</Link> : isUuid(bookingId) ? (
        <Link
          href={`/owner/handover?bookingId=${bookingId}`}
          className="mt-3 inline-flex text-xs font-medium text-teal underline underline-offset-2"
        >
          View handover history
        </Link>
      ) : null}
      {!student && isUuid(studentId) ? (
        <Link
          href={`/owner/handover?studentUserId=${studentId}`}
          className="ml-4 mt-3 inline-flex text-xs font-medium text-teal underline underline-offset-2"
        >
          View student history
        </Link>
      ) : null}
    </details>
  )
}

export function NotificationList({
  recipientId, initialPage,
}: {
  recipientId: string
  initialPage: Awaited<ReturnType<typeof getInboxPage>>
}) {
  const [page, setPage] = useState(initialPage)
  const [loading, setLoading] = useState(false)
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [savingId, setSavingId] = useState<string | null>(null)
  const swipe = useRef<{ id: string; x: number; y: number } | null>(null)
  const [hidden, setHidden] = useState<string[]>([])
  const visible = page.items.filter(item => !hidden.includes(item.id) && (!unreadOnly || !item.read_at))

  // Dismiss only from this view. Important offers remain unread until
  // explicitly acknowledged and reappear on the next visit.
  function dismiss(id: string) {
    setHidden(ids => [...ids, id])
    toast('Hidden for this visit', { action: {
      label: 'Undo', onClick: () => setHidden(ids => ids.filter(value => value !== id)),
    } })
  }

  async function loadMore() {
    setLoading(true)
    try {
      const next = await getInboxPage(createClient(), recipientId, page.items.at(-1))
      setPage((current) => ({ items: [...current.items, ...next.items], hasMore: next.hasMore }))
    } catch {
      toast.error('Older notifications could not be loaded. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  async function markAsRead(id: string) {
    setSavingId(id)
    try {
      const { data, error } = await createClient()
        .from('notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('recipient_id', recipientId)
        .eq('id', id)
        .is('read_at', null)
        .select('read_at')
        .single()

      if (error || !data?.read_at) throw new Error('read_update_failed')
      setPage((current) => ({
        ...current,
        items: current.items.map((item) => item.id === id ? { ...item, read_at: data.read_at } : item),
      }))
      window.dispatchEvent(new Event('resourcehub:notifications-updated'))
    } catch {
      toast.error('Could not mark this notification as read. Refresh and try again.')
    } finally {
      setSavingId(null)
    }
  }

  return (
    <>
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3 sm:px-5">
        <h2 className="font-semibold">Inbox</h2>
        <div role="group" aria-label="Filter messages" className="relative flex rounded-full bg-muted p-1">
          <span
            aria-hidden
            className={`absolute inset-y-1 left-1 w-18 rounded-full bg-navy shadow-sm motion-safe:transition-transform motion-safe:duration-200 ${unreadOnly ? 'translate-x-full' : ''}`}
          />
          {['All', 'Unread'].map((label, index) => (
            <button
              key={label}
              type="button"
              aria-pressed={unreadOnly === (index === 1)}
              onClick={() => setUnreadOnly(index === 1)}
              className="relative min-h-10 w-18 cursor-pointer rounded-full text-sm text-muted-foreground aria-pressed:font-medium aria-pressed:text-white"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {hidden.length > 0 && <button type="button" className="min-h-11 px-4 text-sm text-link underline" onClick={() => setHidden([])}>Restore hidden messages ({hidden.length})</button>}
      {!visible.length && (
        <p role="status" className="p-6 text-sm text-muted-foreground">
          {hidden.length ? 'No more messages in this view.' : page.hasMore ? 'No unread messages in this batch. Load older messages to see more.' : 'You’re all caught up.'}
        </p>
      )}
      <ol className="divide-y divide-border">
        {visible.map((notification) => {
          const unread = notification.read_at === null
          const saving = savingId === notification.id
          return (
            <li
              key={notification.id}
              onTouchStart={event => {
                const touch = event.touches[0]
                swipe.current = event.touches.length === 1 && !(event.target as Element).closest('button, a, summary')
                  ? { id: notification.id, x: touch.clientX, y: touch.clientY } : null
              }}
              onTouchCancel={() => { swipe.current = null }}
              onTouchEnd={event => {
                const start = swipe.current
                swipe.current = null
                const touch = event.changedTouches[0]
                if (touch && start?.id === notification.id && start.x - touch.clientX > 90 &&
                  Math.abs(start.y - touch.clientY) < 32 && !saving) dismiss(notification.id)
              }}
              className={`flex items-start gap-2 p-3 transition-colors duration-150 sm:gap-3 sm:p-5 ${unread ? 'bg-accent/35' : ''}`}
            >
              <span
                aria-hidden
                className={`mt-1.5 size-2 shrink-0 rounded-full bg-action transition-transform ${unread ? '' : 'scale-0'}`}
              />
              <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <h3 className="text-sm font-semibold">
                  {unread && <span className="sr-only">Unread. </span>}{notification.title}
                </h3>
                <time className="mt-1 block text-xs text-muted-foreground" dateTime={notification.created_at}>
                  {messageDate.format(new Date(notification.created_at))} IST
                </time>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{notification.body}</p>
                <HandoverNotificationDetails details={notification.details} recipientId={recipientId} />
              </div>
              <div className="flex shrink-0 flex-col items-end sm:flex-row">
              {unread && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={savingId !== null}
                  aria-busy={saving}
                  aria-label={`Mark ${notification.title} as read`}
                  onClick={() => void markAsRead(notification.id)}
                >
                  {saving ? <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden /> : <Check className="size-4" aria-hidden />}
                  <span className="hidden sm:inline">{saving ? 'Saving…' : 'Mark read'}</span>
                </Button>
              )}
              <button className="inline-grid size-11 place-items-center rounded-lg text-ink-muted hover:bg-muted" type="button"
                aria-label={'Hide ' + notification.title + ' for this visit'} onClick={() => dismiss(notification.id)} disabled={saving}>
                <X className="size-4" aria-hidden />
              </button>
              </div>
            </li>
          )
        })}
      </ol>
      {page.hasMore && (
        <div className="flex justify-center border-t p-4">
          <ProgressButton variant="outline" onClick={loadMore} pending={loading} pendingLabel="Loading…">
            Load older messages
          </ProgressButton>
        </div>
      )}
    </>
  )
}
