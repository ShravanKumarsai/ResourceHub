import { RouteLink as Link } from '@/components/ui/route-link'
import { ArrowUpRight, BriefcaseBusiness, Building2, GraduationCap } from 'lucide-react'
import { workspaceDestination, type WorkspaceId } from '@/lib/auth/access'
import { LogoutButton } from './logout-actions'

const WORKSPACES = {
  student: { label: 'Student / researcher', hint: 'Find equipment and manage bookings', icon: GraduationCap },
  resource_manager: { label: 'Equipment manager', hint: 'Review requests and manage equipment', icon: BriefcaseBusiness },
  institution_admin: { label: 'Institution admin', hint: 'Review memberships and booking rules', icon: Building2 },
}

export function RolePicker({ available, studentPath }: { available: WorkspaceId[]; studentPath: string }) {
  return (
    <section className="w-full max-w-lg bg-card py-6 sm:py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Choose a workspace</h1>
      <p className="mt-2 text-sm text-ink-muted">We’ll remember your choice on this device. Switch anytime from your account menu.</p>
      <nav aria-label="Your workspaces" className="my-6 grid gap-3">
        {available.map(workspace => {
          const { icon: Icon, label, hint } = WORKSPACES[workspace]
          return (
            <Link
              key={workspace}
              href={workspace === 'student' ? studentPath : workspaceDestination(workspace, null)}
              className="flex items-center gap-3 rounded-2xl border border-line p-4 hover:bg-surface focus-visible:ring-2 focus-visible:ring-teal motion-safe:transition-colors"
            >
              <Icon className="size-5 shrink-0 text-teal" aria-hidden />
              <span>
                <span className="block font-semibold">{label}</span>
                <span className="mt-1 block text-sm text-ink-muted">{hint}</span>
              </span>
              <ArrowUpRight className="ml-auto size-4 shrink-0" aria-hidden />
            </Link>
          )
        })}
      </nav>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/auth/status" className="inline-flex min-h-11 items-center text-sm font-medium text-teal hover:underline">
          Manage memberships
        </Link>
        <LogoutButton />
      </div>
    </section>
  )
}
