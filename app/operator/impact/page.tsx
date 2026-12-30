import { notFound } from 'next/navigation'
import { RouteLink as Link } from '@/components/ui/route-link'
import { PageHeader, SectionCard } from '@/components/page-header'
import { impact } from '@/app/institution/reports/impact-api'

type Network = {
  active: number; verified: number; listed: number; repair: number; borrowing: number
  completed: number; waiting: number; finance: number; projects: number
}
export const metadata = { title: 'University network' }

export default async function NetworkImpact() {
  const { data, error } = await impact<Network>(null, 30)
  if (error?.code === '42501') notFound()
  return <main id="main" className="container-page min-h-screen space-y-6 py-8">
    <Link href="/operator" className="inline-flex min-h-11 items-center font-semibold text-link">University verification</Link>
    <PageHeader title="University network" description="Aggregate capacity, open queues and recent activity across participating universities."/>
    {!data ? <p role="alert">Network totals are temporarily unavailable.</p> :
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <SectionCard title="Current capacity">
          <p>{data.verified} verified domains across {data.active} active universities</p>
          <p>{data.listed} listed instruments · {data.repair} under repair</p>
          <p>{data.waiting} waiting requests · {data.finance} open invoices</p>
        </SectionCard>
        <SectionCard title="Last 30 days">
          <p>{data.borrowing} universities with awarded sessions</p>
          <p>{data.completed} confirmed returns · {data.projects} new projects</p>
        </SectionCard>
      </div>}
  </main>
}
