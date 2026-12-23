import { TrainingTasks } from '@/components/resource/training-tasks'
import type { Metadata } from 'next'
import { StudentBookings } from '@/components/student/student-bookings'

export const metadata: Metadata = { title: 'My bookings' }

export default function Page() {
  return <><TrainingTasks /><StudentBookings /></>
}
