import { RouteLink as Link } from '@/components/ui/route-link'
import { PageHeader } from '@/components/page-header'
import { formatINR } from '@/lib/format'
import { finance } from '../finance-api'

export const metadata = { title: 'Faculty supervision' }

type Supervised = {
  id: string; name: string; budget: number; usage: number; outputs: number; next: string | null
}

export default async function Supervision() {
  const { data, error } = await finance<Supervised[]>('supervision')
  return <main id="main" className="container-page min-h-screen space-y-6 py-8 wrap-anywhere">
    <Link href="/projects" className="inline-flex min-h-11 items-center font-semibold text-link">All projects</Link>
    <PageHeader title="Faculty supervision" description="Review experiments, recorded usage and outputs for projects you endorsed."/>
    {error?.code === '42501' ? <p role="alert">Active campus staff access and two-step verification are required.</p>
      : !data ? <p role="alert">Unable to load supervised projects. Reload to retry.</p>
      : data.length === 0 ? <p>Endorse a project invitation in Projects to see it here.</p>
      : <ul className="grid gap-4 sm:grid-cols-2">{data.map(p => <li key={p.id}>
        <Link href={'/projects?id=' + p.id} className="surface-panel block space-y-2 p-5">
          <h2 className="font-semibold text-link">{p.name}</h2>
          <p>{formatINR(p.usage)} usage · {formatINR(p.budget)} planned budget</p>
          <p>{p.outputs} outputs · {p.next ? 'Next experiment ' + p.next : 'No upcoming experiments'}</p>
        </Link>
      </li>)}</ul>}
  </main>
}
