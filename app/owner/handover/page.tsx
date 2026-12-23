import type { Metadata } from 'next'
import { ManagerHandoverHistory } from '@/components/app/manager-handover-history'

export const metadata: Metadata = { title: 'Handover history' }

export default function Page() {
  return <ManagerHandoverHistory />
}
