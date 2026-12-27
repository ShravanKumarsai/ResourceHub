import { requireWorkspaceRole } from '@/lib/auth/workspace'
import { readPage } from '@/app/bookings/workspace'
import { TrainingTasks } from '@/components/resource/training-tasks'
import type { Metadata } from 'next'
import { OwnerRequests } from '@/components/owner/owner-requests'

export const metadata: Metadata = { title: 'Booking requests' }

export default async function Page() {
  const { supabase } = await requireWorkspaceRole('resource_manager')
  const initial = await readPage(supabase, true).catch(() => null)
  return <><TrainingTasks manager /><OwnerRequests initial={initial} /></>
}
