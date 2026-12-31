import { requireWorkspaceRole } from '@/lib/auth/workspace'
import { isUuid } from '@/lib/auth/access'
import { firstPage, readPage } from '@/app/bookings/workspace'
import { TrainingTasks } from '@/components/resource/training-tasks'
import type { Metadata } from 'next'
import { StudentBookings } from '@/components/student/student-bookings'

export const metadata: Metadata = { title: 'My bookings' }

export default async function Page({ searchParams }: { searchParams: Promise<{ booking?: string }> }) {
  const { supabase } = await requireWorkspaceRole('student')
  const { booking } = await searchParams
  const search = isUuid(booking) ? booking : ''
  const initial = await readPage(supabase, false, { ...firstPage, search }).catch(() => null)
  return (
    <>
      <TrainingTasks />
      <StudentBookings key={search} initialSearch={search} initial={initial} />
    </>
  )
}
