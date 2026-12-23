import type { Metadata } from 'next'
import { InstitutionDashboard } from '@/components/institution/institution-dashboard'
import { getInstitutionDashboardData } from '@/lib/institution/dashboard-queries'

export const metadata: Metadata = { title: 'Institution dashboard' }

export default async function InstitutionDashboardPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const dashboard = await getInstitutionDashboardData(await searchParams)
  return (
    <InstitutionDashboard
      {...dashboard}
    />
  )
}
