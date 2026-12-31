import { requireAuthenticatedUser } from '@/lib/auth/server'
import { RouteLink as Link } from '@/components/ui/route-link'
import { PageHeader, SectionCard } from '@/components/page-header'
import { formatINR } from '@/lib/format'

export default async function Supervisor() {
  const { supabase } = await requireAuthenticatedUser()
  const { data, error } = await supabase.rpc('project_ledger', { p_action: 'supervise', p_data: {} })
  const projects = data as unknown as {
    id: string
    name: string
    next: string
    budget: number
    usage: number
    sessions: number
  }[]
  return (
    <main id="main" className="container-page space-y-6 py-10">
      <Link href="/projects" className="text-link">
        ← Research projects
      </Link>
      <PageHeader
        title="Faculty supervision"
        description="Review experiments, equipment and spending for projects you endorse."
      />
      {error ? (
        <p role="alert">
          Active campus staff access and two-step verification are required. <Link href="/auth/enroll">Set up MFA</Link>
        </p>
      ) : !projects.length ? (
        <p>Accept a supervisor invitation in Research projects to see it here.</p>
      ) : (
        projects.map((p) => (
          <SectionCard
            key={p.id}
            title={p.name}
            actions={
              <Link href={'/projects?id=' + p.id} className="text-link">
                Review sessions →
              </Link>
            }
          >
            {p.sessions} sessions · {formatINR(p.usage)} used of {formatINR(p.budget)} · Next experiment{' '}
            {p.next ?? 'unscheduled'}
          </SectionCard>
        ))
      )}
    </main>
  )
}
