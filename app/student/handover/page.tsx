import type { Metadata } from 'next'
import { HandoverView, type Session } from '@/components/app/handover-view'
import { SectionCard } from '@/components/page-header'
import { TrainingTasks } from '@/components/resource/training-tasks'
import { requireWorkspaceRole } from '@/lib/auth/workspace'
import { CONDITION_LABEL, formatDateTime } from '@/lib/format'
import type { ConditionRating } from '@/lib/types'

export const metadata: Metadata = { title: 'Collect & return' }

type Receipt = {
  booking_id: string
  checked_in_at: string
  returned_on_time: boolean
  resources: { name: string } | null
  report: { rating: ConditionRating; notes: string } | null
}

export default async function Page() {
  const { supabase, user } = await requireWorkspaceRole('student')
  const now = new Date()
  // Keep outstanding returns independent of the history limit and of the scheduled end.
  const [active, recent] = await Promise.all([
    supabase.from('bookings')
      .select('id, institution_id, requester_user_id, starts_at, ends_at, status, resources(name), loan:handover_records!handover_records_booking_id_fkey(checked_out_at, check_in_deadline)')
      .eq('requester_user_id', user.id)
      .or(`status.eq.in_use,and(status.eq.approved,ends_at.gt.${now.toISOString()})`)
      .order('starts_at')
      .overrideTypes<Session[], { merge: false }>(),
    supabase.from('handover_records')
      .select('booking_id, checked_in_at, returned_on_time, resources(name), report:condition_reports!handover_records_check_in_report_id_fkey(rating, notes)')
      .eq('student_user_id', user.id)
      .not('checked_in_at', 'is', null)
      .order('checked_in_at', { ascending: false })
      .limit(5)
      .overrideTypes<Receipt[], { merge: false }>(),
  ])
  return (
    <>
      <TrainingTasks />
      <HandoverView sessions={active.error ? null : active.data} initialTime={now.getTime()} />
      {recent.error ? <p role="alert" className="mt-6 text-sm">Recent returns could not be loaded. Refresh to try again.</p>
        : recent.data.length > 0 && (
          <div className="mt-6">
            <SectionCard title="Recent returns">
              <ul className="divide-line-muted divide-y">
                {recent.data.map(row => (
                  <li key={row.booking_id} className="wrap-anywhere py-3 text-sm first:pt-0 last:pb-0">
                    <p className="font-semibold">{row.resources?.name ?? 'Resource'} · {row.returned_on_time ? 'Returned on time' : 'Returned late'}</p>
                    <p className="text-ink-muted mt-1">{formatDateTime(row.checked_in_at)}{row.report && ` · ${CONDITION_LABEL[row.report.rating]}`}</p>
                    {row.report?.notes && <p className="mt-1 whitespace-pre-wrap">{row.report.notes}</p>}
                    <p className="text-ink-muted mt-1 text-xs">Booking {row.booking_id}</p>
                  </li>
                ))}
              </ul>
            </SectionCard>
          </div>
        )}
    </>
  )
}
