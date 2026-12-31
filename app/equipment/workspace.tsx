import { notFound } from 'next/navigation'
import { ArrowUpRight, BookOpenCheck, Wrench } from 'lucide-react'
import { requireAuthenticatedUser } from '@/lib/auth/server'
import { isUuid } from '@/lib/auth/access'
import { EmptyState, PageHeader, SectionCard } from '@/components/page-header'
import { RouteLink as Link } from '@/components/ui/route-link'
import { Textarea } from '@/components/ui/textarea'
import { formatDateTime } from '@/lib/format'
import { WorkflowForm } from '@/components/app/workflow-form'
import { saveSafety } from './actions'

type Unit = {
  id: string
  name: string
  campus: string
  decision?: string
  expiry?: string
  due: boolean
  procedure_due: boolean
  assigned: boolean
  retired: boolean
}

export async function Workspace<T extends { name: string; archived?: boolean }>({
  area,
  id,
  details,
}: {
  area: 'equipment' | 'training'
  id?: string
  details: (data: T, id: string) => React.ReactNode
}) {
  const { supabase } = await requireAuthenticatedUser()
  if (id && !isUuid(id)) notFound()
  const { data, error } = await supabase.rpc('equipment_safety', {
    p_action: id ? area : 'index',
    p_data: id ? { id } : { area },
  })
  if (error?.code === '42501') notFound()
  const training = area === 'training'
  const title = training ? 'Training passport' : 'Equipment & service'
  const unit = data as unknown as T
  const units = data as unknown as Unit[]
  return (
    <main id="main" className="container-page min-h-screen space-y-6 py-8 wrap-anywhere">
      <nav className="flex flex-wrap gap-x-6 text-sm font-semibold text-link [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center">
        <Link href="/auth/status">Workspaces</Link>
        {id && <Link href={'/' + area}>{title}</Link>}
        <Link href={training ? '/student/explore' : '/training'}>
          {training ? 'Explore resources' : 'Training passport'}
        </Link>
      </nav>
      {error || !data ? (
        <p role="alert">Equipment records unavailable. Please refresh the page.</p>
      ) : id ? (
        <>
          <PageHeader
            title={unit.name}
            description={title}
            actions={
              !unit.archived && (
                <a
                  href="#hazard"
                  className="inline-flex min-h-11 items-center font-semibold text-status-rejected underline"
                >
                  Report urgent hazard
                </a>
              )
            }
          />
          {details(unit, id)}
          {!unit.archived && (
            <div id="hazard" className="scroll-mt-6">
              <SectionCard title="Urgent safety report">
                <p className="mb-4 text-sm">
                  <strong>
                    Move to safety. In India, call{' '}
                    <a href="tel:112" className="underline">
                      112
                    </a>{' '}
                    for immediate help.
                  </strong>{' '}
                  This form records a critical incident and alerts campus staff in ResourceHub. It does not contact
                  emergency services.
                </p>
                <WorkflowForm action={saveSafety.bind(null, id, 'emergency')} label="Alert campus staff" danger>
                  <label>
                    Location and hazard
                    <Textarea name="note" minLength={10} maxLength={1000} required />
                  </label>
                </WorkflowForm>
              </SectionCard>
            </div>
          )}
        </>
      ) : (
        <>
          <PageHeader
            title={title}
            description={
              training
                ? 'Review safety procedures, practical assessments and qualification expiry.'
                : 'Check service due dates, technician assignments and the history of each unit.'
            }
          />
          {units.length === 0 ? (
            <EmptyState
              icon={training ? BookOpenCheck : Wrench}
              title="No equipment here yet"
              description={
                training
                  ? 'Equipment appears here once your campus grants access.'
                  : 'Managed units and maintenance assignments will appear here.'
              }
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {units.map((u) => (
                <Link
                  key={u.id}
                  className="surface-panel flex min-w-0 items-center gap-3 p-5 hover:border-current"
                  href={'/' + area + '?id=' + u.id}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-ink-muted">{u.campus}</p>
                    <h2 className="my-1 font-semibold">{u.name}</h2>
                    <p className="text-sm">
                      {training
                        ? u.decision
                          ? 'Practical assessment · ' +
                            u.decision +
                            (u.expiry ? ' · ' + formatDateTime(u.expiry) : '')
                          : 'View training and safety'
                        : u.retired
                          ? 'Retired'
                          : u.assigned
                            ? 'Assigned to you'
                            : 'Equipment passport'}
                      {u.procedure_due && <strong className="text-status-pending"> · Safety quiz due</strong>}
                      {u.due && !u.retired && <strong className="text-status-rejected"> · Service due</strong>}
                    </p>
                  </div>
                  <ArrowUpRight aria-hidden size={18} className="text-link" />
                </Link>
              ))}
            </div>
          )}
        </>
      )}
    </main>
  )
}
