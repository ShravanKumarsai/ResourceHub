import { cookies } from 'next/headers'
import { AppShell } from '@/components/app/app-shell'
import { getAccountIdentity } from '@/lib/auth/identity'
import { requireInstitutionAdmin } from '@/lib/auth/institution-admin'

export const dynamic = 'force-dynamic'

export default async function InstitutionLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user, institution } = await requireInstitutionAdmin()
  const initialSidebarOpen = (await cookies()).get('sidebar_state')?.value !== 'false'
  const identity = await getAccountIdentity(supabase, user, institution.name)
  return (
    <AppShell role="institution" userId={user.id} identity={identity} initialSidebarOpen={initialSidebarOpen}>
      {children}
    </AppShell>
  )
}
