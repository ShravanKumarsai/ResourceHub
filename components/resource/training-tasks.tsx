import { RouteLink as Link } from '@/components/ui/route-link'
import { ShieldAlert } from 'lucide-react'
import { requireWorkspaceRole } from '@/lib/auth/workspace'

export async function TrainingTasks({ manager = false }: { manager?: boolean }) {
  const { supabase } = await requireWorkspaceRole(manager ? 'resource_manager' : 'student')
  const { data, error } = await supabase.rpc('training_tasks', { p_manager: manager })
  if (error) return <p role="status" className="mb-4 text-sm">Training status unavailable. Check the listing before collection.</p>
  if (!data?.length) return null
  return (
    <section className="mb-5 space-y-2 rounded-xl bg-status-pending-bg p-4 text-sm text-status-pending" aria-label="Training tasks">
      <h2 className="flex items-center gap-2 font-semibold"><ShieldAlert size={18} aria-hidden />Training required</h2>
      {data.map(item => (
        <Link key={item.resource_id} className="block py-1 underline underline-offset-4"
          href={manager ? '/owner/resources/' + item.resource_id + '#equipment-controls' : '/student/explore/' + item.resource_id + '#training'}>
          {item.title} · {item.action_needed}
        </Link>
      ))}
    </section>
  )
}
