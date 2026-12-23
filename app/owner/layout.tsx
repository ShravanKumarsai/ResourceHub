import { cookies } from 'next/headers'
import { AppShell } from '@/components/app/app-shell'
import { getAccountIdentity } from '@/lib/auth/identity'
import { requireWorkspaceRole } from '@/lib/auth/workspace'

export const dynamic = 'force-dynamic'

export default async function OwnerLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user, institutionName } = await requireWorkspaceRole('resource_manager')
  const initialSidebarOpen = (await cookies()).get('sidebar_state')?.value !== 'false'
  const identity = await getAccountIdentity(supabase, user, institutionName)
  return (
    <AppShell role="owner" userId={user.id} identity={identity} initialSidebarOpen={initialSidebarOpen}>
      {children}
    </AppShell>
  )
}
