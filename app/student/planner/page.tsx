import { requireWorkspaceRole } from '@/lib/auth/workspace'
import { indiaDate } from '@/lib/format'
import { PageHeader } from '@/components/page-header'
import { Planner, type Inventory } from './planner'

export default async function SessionPlanner() {
  const { supabase } = await requireWorkspaceRole('student')
  const { data, error } = await supabase.rpc('session_planner', { p_action: 'mine', p_data: {} })
  return <div className="grid min-w-0 gap-5">
    <PageHeader title="Session planner" description="Find a shared opening for up to four instruments at one university. All times are IST." />
    {error || !data ? <p role="alert">Planning is unavailable. Reload this page to try again.</p> :
      <Planner initial={data as unknown as Inventory} today={indiaDate(new Date().toISOString())} />}
  </div>
}
