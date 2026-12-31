import type { Metadata } from 'next'
import { requireWorkspaceRole } from '@/lib/auth/workspace'
import { PageHeader } from '@/components/page-header'
import { SessionPlanner, type Options } from './session-planner'

export const metadata: Metadata = { title: 'Session planner' }

export default async function Page() {
  const { supabase } = await requireWorkspaceRole('student')
  const { data, error } = await supabase.rpc('session_planner', { p_action: 'options', p_data: {} })
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title="Session planner"
        description="Find a time for one item or a whole experiment. All times are in IST."
      />
      {error || !data ? (
        <p role="alert">Could not load the planner. Refresh to try again.</p>
      ) : (
        <SessionPlanner initial={data as Options} />
      )}
    </div>
  )
}
