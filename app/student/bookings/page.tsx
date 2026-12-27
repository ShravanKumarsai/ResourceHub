import { requireWorkspaceRole } from '@/lib/auth/workspace'
import { readPage } from '@/app/bookings/workspace'
import { TrainingTasks } from '@/components/resource/training-tasks'
import type { Metadata } from 'next'
import { StudentBookings } from '@/components/student/student-bookings'

export const metadata: Metadata = { title: 'My bookings' }

export default async function Page() {
  const { supabase } = await requireWorkspaceRole('student')
  const initial = await readPage(supabase, false).catch(() => null)
  return <><TrainingTasks /><StudentBookings initial={initial} /></>
}
