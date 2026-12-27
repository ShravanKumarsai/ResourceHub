'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeftRight, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { recordBookingCondition } from '@/app/bookings/actions'
import { handoverAction } from '@/app/bookings/schedule'
import { ConditionDialog, type ReportInput } from '@/components/app/condition-dialog'
import { EmptyState, PageHeader, SectionCard } from '@/components/page-header'
import { Button, buttonVariants } from '@/components/ui/button'
import { RouteLink } from '@/components/ui/route-link'
import type { ConditionRating } from '@/lib/types'
import { CONDITION_LABEL, formatDateTime } from '@/lib/format'
import { createClient } from '@/lib/supabase/client'

export type Session = {
  id: string
  requester_user_id: string
  institution_id: string
  starts_at: string
  ends_at: string
  status: 'approved' | 'in_use'
  resources: { name: string; under_repair: boolean } | null
  loan: {
    checked_out_at: string
    check_in_deadline: string
    checkout_verified_at: string | null
    checkout_rating: ConditionRating | null
    checkout_notes: string | null
  } | null
}

function sessionTime(row: Session) {
  return `${formatDateTime(row.starts_at)} – ${formatDateTime(row.ends_at)}`
}

export function HandoverView({ sessions, initialTime }: { sessions: Session[] | null; initialTime: number }) {
  const router = useRouter()
  const [refreshing, startRefresh] = useTransition()
  const [now, setNow] = useState(initialTime)
  const [dialog, setDialog] = useState<Session | null>(null)

  useEffect(() => {
    // Update at the next start, end or deadline without polling Supabase.
    let timer: number
    function tick() {
      window.clearTimeout(timer)
      const time = Date.now()
      setNow(time)
      let delay = 60_000
      for (const row of sessions ?? []) {
        for (const date of [row.starts_at, row.ends_at, row.loan?.check_in_deadline]) {
          if (!date) continue
          const remaining = Date.parse(date) - time
          if (remaining >= 0) delay = Math.min(delay, remaining + 1)
        }
      }
      timer = window.setTimeout(tick, delay)
    }
    function resume() {
      if (document.visibilityState !== 'visible') return
      tick()
      if (!dialog) startRefresh(() => router.refresh())
    }
    tick()
    document.addEventListener('visibilitychange', resume)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [sessions, dialog, router])

  async function save(report: ReportInput) {
    if (!dialog) throw new Error('Reopen the handover and try again.')
    const phase = dialog.status === 'in_use' ? 'check_in' : 'check_out'
    if (phase === 'check_out' && handoverAction(dialog.status, dialog.starts_at, dialog.ends_at, Date.now()) !== 'checkout') {
      throw new Error('Checkout is available only during your approved session.')
    }
    const bucket = createClient().storage.from('handover-evidence')
    const evidencePaths: string[] = []
    let submitted = false
    try {
      for (const file of report.evidenceFiles) {
        const extension = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1]
        const path = `${dialog.institution_id}/${dialog.id}/${phase}/${dialog.requester_user_id}/${crypto.randomUUID()}.${extension}`
        const { error } = await bucket.upload(path, file, { contentType: file.type, upsert: false })
        if (error) throw new Error('An attachment could not be uploaded. Check the file and try again.')
        evidencePaths.push(path)
      }

      submitted = true
      const result = await recordBookingCondition({
        bookingId: dialog.id, phase, rating: report.rating, notes: report.notes,
        checklist: report.checklist, evidencePaths,
      })
      if ('error' in result) {
        submitted = false
        throw new Error(result.error)
      }
      if (result.ok !== true) throw new Error('Unconfirmed save')
    } catch (error) {
      // A lost response can follow a commit. Storage RLS allows deletion only
      // for unused paths, and these keys belong to this attempt alone.
      if (evidencePaths.length) {
        try {
          const { error: cleanupError } = await bucket.remove(evidencePaths)
          if (cleanupError) console.warn('Could not clean up unused handover attachments.')
        } catch {
          console.warn('Could not clean up unused handover attachments.')
        }
      }
      if (submitted) throw new Error('Save could not be confirmed. Close this form and refresh before trying again.')
      throw error
    }
    toast.success(phase === 'check_out' ? 'Checked out' : 'Return reported', {
      description: dialog.resources?.name ?? 'Condition report saved.',
    })
  }

  const rows = sessions ?? []
  const action = (row: Session) => handoverAction(row.status, row.starts_at, row.ends_at, now)
  const returns = rows.filter(row => action(row) === 'return')
  const held = (row: Session) => row.status === 'approved' && row.resources?.under_repair
  const paused = rows.filter(row => held(row) && !!action(row))
  const ready = rows.filter(row => !held(row) && action(row) === 'checkout')
  const upcoming = rows.filter(row => !held(row) && action(row) === 'upcoming')

  function list(items: Session[]) {
    return (
      <ul className="divide-line-muted divide-y">
        {items.map(row => {
          const deadline = row.loan?.check_in_deadline
          const overdue = deadline && Date.parse(deadline) < now
          return (
            <li key={row.id} id={`booking-${row.id}`} className="flex scroll-mt-24 flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1 wrap-anywhere text-sm">
                <p className="font-semibold">{row.resources?.name ?? 'Resource'}</p>
                <p className="text-ink-muted mt-1 text-[13px]">{sessionTime(row)}</p>
                {row.loan && <p className="mt-2">Checked out {formatDateTime(row.loan.checked_out_at)}</p>}
                {row.loan && (row.loan.checkout_verified_at && row.loan.checkout_rating ? <>
                  <p className="mt-1">Checkout verified · {CONDITION_LABEL[row.loan.checkout_rating]} · {formatDateTime(row.loan.checkout_verified_at)}</p>
                  {row.loan.checkout_notes && <p className="whitespace-pre-wrap text-ink-muted">{row.loan.checkout_notes}</p>}
                </> : <p className="mt-1 text-ink-muted">Awaiting manager verification. You can still return this resource.</p>)}
                {deadline && <p className={overdue ? 'text-status-rejected font-semibold' : 'font-medium'}>
                  {overdue ? 'Overdue · Return was due' : 'Return by'} {formatDateTime(deadline)}
                </p>}
                <p className="text-ink-muted mt-1 text-xs">Booking {row.id}</p>
              </div>
              {held(row) ? <RouteLink href="/student/bookings" className={buttonVariants({ variant: 'outline' })}>Change booking</RouteLink> : action(row) !== 'upcoming' && (
                <Button onClick={() => setDialog(row)}>{row.status === 'in_use' ? 'Return resource' : 'Check out'}</Button>
              )}
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Collect & return" description="Record the condition when you collect a resource and again when you return it."
        actions={<Button variant="outline" disabled={refreshing} onClick={() => startRefresh(() => router.refresh())}>
          <RefreshCw aria-hidden />{refreshing ? 'Refreshing…' : 'Refresh'}
        </Button>} />
      {sessions === null ? <p role="alert">Could not load your sessions. Refresh to try again.</p> : (
        <>
          {returns.length > 0 && <SectionCard title="To return" description="You can still record a return after the deadline.">{list(returns)}</SectionCard>}
          {paused.length > 0 && <SectionCard title="Checkout paused" description="Under maintenance. Keep your reservation, choose another resource or save a new time.">{list(paused)}</SectionCard>}
          {ready.length > 0 && <SectionCard title="Ready for checkout">{list(ready)}</SectionCard>}
          {upcoming.length > 0 && <SectionCard title="Upcoming sessions" description="Checkout opens at the scheduled start and closes at the end.">{list(upcoming)}</SectionCard>}
          {!returns.length && !paused.length && !ready.length && !upcoming.length && (
            <EmptyState icon={ArrowLeftRight} title="Nothing to collect or return" description="Your upcoming and active sessions will appear here."
              action={<RouteLink href="/student/bookings" className={buttonVariants({ variant: 'outline' })}>My bookings</RouteLink>} />
          )}
        </>
      )}
      {dialog && (
        <ConditionDialog key={dialog.id} booking={dialog.id} open onOpenChange={open => { if (!open) setDialog(null) }}
          mode={dialog.status === 'in_use' ? 'in' : 'out'} resourceName={dialog.resources?.name ?? 'Resource'}
          session={sessionTime(dialog)} onSubmit={save} />
      )}
    </div>
  )
}
