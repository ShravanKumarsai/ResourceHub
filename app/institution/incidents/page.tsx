import { ServiceNotes } from '@/components/app/service-notes'
import type { Metadata } from 'next'
import { IncidentsView } from '@/components/app/incidents-view'

export const metadata: Metadata = { title: 'Institution incidents' }

export default function Page() {
  return <><ServiceNotes /><IncidentsView role="institution" /></>
}
