import { MissedCollections } from '@/components/owner/lab-controls'
import type { Metadata } from 'next'
import { HandoverView, type Session } from '@/components/app/handover-view'
import { SectionCard } from '@/components/page-header'
import { CheckCircle2, Clock3 } from 'lucide-react'
import { TrainingTasks } from '@/components/resource/training-tasks'
import { requireWorkspaceRole } from '@/lib/auth/workspace'
import { CONDITION_LABEL, formatDateTime } from '@/lib/format'
import type { ConditionRating } from '@/lib/types'

export const metadata: Metadata = { title: 'Collect & return' }

type Receipt = {
  repair_started_at: string | null
  repair_finished_at: string | null
  repair_summary: string | null
  booking_id: string
  checkout_verified_at: string | null
  checkout_rating: ConditionRating | null
  checkout_notes: string | null
  return_confirmed_at: string | null
  return_rating: ConditionRating | null
  return_notes: string | null
  checked_in_at: string
  returned_on_time: boolean
  resources: { name: string } | null
  report: { rating: ConditionRating; notes: string } | null
}

export default async function Page() {
  const { supabase, user } = await requireWorkspaceRole('student')
  const now = new Date()
  // Keep outstanding returns independent of the history limit and of the scheduled end.
  const [active, recent, absences] = await Promise.all([
    supabase.from('bookings')
      .select('id, institution_id, requester_user_id, starts_at, ends_at, status, resources(name, under_repair), loan:handover_records!handover_records_booking_id_fkey(checked_out_at, check_in_deadline, checkout_verified_at, checkout_rating, checkout_notes)')
      .eq('requester_user_id', user.id)
      .or(`status.eq.in_use,and(status.eq.approved,ends_at.gt.${now.toISOString()})`)
      .order('starts_at')
      .overrideTypes<Session[], { merge: false }>(),
    supabase.from('handover_records')
      .select('booking_id, checked_in_at, returned_on_time, checkout_verified_at, checkout_rating, checkout_notes, return_confirmed_at, return_rating, return_notes, repair_started_at, repair_finished_at, repair_summary, resources(name), report:condition_reports!handover_records_check_in_report_id_fkey(rating, notes)')
      .eq('student_user_id', user.id)
      .not('checked_in_at', 'is', null)
      .order('checked_in_at', { ascending: false })
      .limit(5)
      .overrideTypes<Receipt[], { merge: false }>(),
    supabase.rpc('lab_operations', { p_action: 'absences', p_data: {} }),
  ])
  return (
    <>
      <TrainingTasks />
      {absences.error ? <p role="alert">Could not load missed collections.</p> :
        <MissedCollections rows={absences.data as Parameters<typeof MissedCollections>[0]['rows']} />}
      <HandoverView sessions={active.error ? null : active.data} initialTime={now.getTime()} />
      {recent.error ? <p role="alert" className="mt-6 text-sm">Recent returns could not be loaded. Refresh to try again.</p>
        : recent.data.length > 0 && (
          <div className="mt-6">
            <SectionCard title="Recent returns">
              <ul className="divide-line-muted divide-y">
                {recent.data.map(row => (
                  <li key={row.booking_id} className="wrap-anywhere py-3 text-sm first:pt-0 last:pb-0">
                    <p className="font-semibold">{row.resources?.name ?? 'Resource'} · {row.returned_on_time ? 'Returned on time' : 'Returned late'}</p>
                    <p className="text-ink-muted mt-1">{formatDateTime(row.checked_in_at)}{row.report && ` · You reported ${CONDITION_LABEL[row.report.rating].toLowerCase()}`}</p>
                    {row.report?.notes && <p className="mt-1 whitespace-pre-wrap">{row.report.notes}</p>}
                    <div className="mt-3 space-y-2 rounded-lg border-l-2 border-action bg-canvas p-3 text-[13px] leading-5">
                      {row.checkout_verified_at && row.checkout_rating && <>
                        <p>Checkout verified · {CONDITION_LABEL[row.checkout_rating]} · {formatDateTime(row.checkout_verified_at)}</p>
                        {row.checkout_notes && <p className="whitespace-pre-wrap">{row.checkout_notes}</p>}
                      </>}
                      {row.return_confirmed_at && row.return_rating ? <>
                        <p className="flex items-center gap-2 font-semibold text-status-approved"><CheckCircle2 size={16} className="shrink-0" aria-hidden />Return confirmed · {CONDITION_LABEL[row.return_rating]} · {formatDateTime(row.return_confirmed_at)}</p>
                        {row.return_notes && <p className="whitespace-pre-wrap">{row.return_notes}</p>}
                        {row.repair_started_at && <p className={row.repair_finished_at ? 'font-medium text-status-approved' : 'font-medium text-status-maintenance'}>{row.repair_finished_at
                          ? 'Repair completed · ' + formatDateTime(row.repair_finished_at)
                          : 'Under maintenance · ' + formatDateTime(row.repair_started_at)}</p>}
                        {row.repair_summary && <p className="whitespace-pre-wrap">{row.repair_summary}</p>}
                        {row.report && row.report.rating !== row.return_rating && <p>The manager recorded a different condition. Contact them if you have questions.</p>}
                      </> : <p className="flex items-center gap-2 font-medium text-status-pending"><Clock3 size={16} className="shrink-0" aria-hidden />Awaiting manager confirmation. Your return time is already recorded.</p>}
                    </div>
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
