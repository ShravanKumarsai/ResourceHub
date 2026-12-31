import { Landmark, CalendarRange } from 'lucide-react'
import { ToolWorkspace } from '@/components/app/tool-workspace'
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
  return <ToolWorkspace area="Network administration" links={<>
      <Link href="/operator">University verification</Link>
      <Link href="/operator/impact" aria-current="page">University network</Link>
    </>}>
    <PageHeader title="University network" description="Aggregate capacity, open queues and recent activity across participating universities."/>
    {!data ? <p role="alert">Network totals are temporarily unavailable.</p> :
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <SectionCard icon={<Landmark />} title="Current capacity">
          <Metrics values={{'Active universities':data.active, 'Verified domains':data.verified, 'Listed instruments':data.listed, 'Under repair':data.repair, 'Waiting requests':data.waiting, 'Open invoices':data.finance}}/>
        </SectionCard>
        <SectionCard icon={<CalendarRange />} title="Last 30 days">
          <Metrics values={{'Universities with awarded sessions':data.borrowing, 'Confirmed returns':data.completed, 'New projects':data.projects}}/>
        </SectionCard>
      </div>}
  </ToolWorkspace>
}

function Metrics({values}: {values: Record<string, number>}) {
  return <dl className="grid grid-cols-2 gap-3">{Object.entries(values).map(([label, count]) =>
    <div key={label} className="flex flex-col-reverse justify-end gap-1 rounded-lg bg-canvas p-3">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="text-2xl font-semibold tracking-tight tabular-nums">{count.toLocaleString('en-IN')}</dd>
    </div>
  )}</dl>
}
