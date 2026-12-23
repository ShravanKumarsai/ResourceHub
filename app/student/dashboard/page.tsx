import { TrainingTasks } from '@/components/resource/training-tasks'
import type { Metadata } from 'next'
import { StudentDashboard } from '@/components/student/student-dashboard'

export const metadata: Metadata = { title: 'Student dashboard' }

export default function Page() {
  return <><TrainingTasks /><StudentDashboard /></>
}
