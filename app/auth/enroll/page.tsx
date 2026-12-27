import { redirect } from 'next/navigation'
import { AccountSecurity } from '@/components/auth/account-security'
import { LogoutButton } from '@/components/auth/logout-actions'
import { requireAuthenticatedUser } from '@/lib/auth/server'

export default async function EnrollPage({ searchParams }: { searchParams: Promise<{ workspace?: string }> }) {
  const { user } = await requireAuthenticatedUser()
  const workspace = (await searchParams).workspace === 'institution_admin' ? 'institution_admin' : 'resource_manager'
  const destination = '/auth/workspace?workspace=' + workspace
  if (user.factors?.some(f => f.factor_type === 'totp' && f.status === 'verified')) redirect(destination)
  return <div className="w-full max-w-lg space-y-5">
    <h1 className="text-2xl font-semibold">Secure your staff access</h1>
    <p className="text-sm leading-6 text-ink-muted">Your campus requires an authenticator for staff. Add a device now.
      Contact your campus IT office if you need help recovering access.</p>
    <AccountSecurity canEnroll factors={[]} destination={destination} />
    <LogoutButton />
  </div>
}
