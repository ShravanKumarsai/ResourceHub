import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { AuthenticatorCode } from '@/components/auth/authenticator-code'
import { LogoutButton } from '@/components/auth/logout-actions'
import { requireFirstFactor } from '@/lib/auth/server'
import { withResource } from '@/lib/auth/access'

export const metadata: Metadata = { title: 'Verify sign-in' }

export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ reset?: string; resource?: string }>
}) {
  const [{ user, supabase }, params] = await Promise.all([requireFirstFactor(), searchParams])
  const destination = params.reset === '1' ? '/reset-password' : withResource('/auth/workspace', params.resource)
  const factors = (user.factors ?? []).filter(
    factor => factor.factor_type === 'totp' && factor.status === 'verified',
  )
  const { data, error } = await supabase.auth.getClaims()
  if (error || !data || data.claims.sub !== user.id) redirect('/login')
  if (!factors.length || data.claims.aal === 'aal2') redirect(destination)

  return (
    <div className="w-full max-w-md space-y-5 rounded-3xl border border-line bg-card p-6 shadow-sm">
      <h1 className="text-2xl font-semibold">Verify your sign-in</h1>
      <p className="text-sm text-ink-muted">Enter the six-digit code from your authenticator app.</p>
      <AuthenticatorCode factors={factors.map(factor => factor.id)} destination={destination} />
      <p className="text-sm text-ink-muted">Lost your device? Contact your institution for help recovering access.</p>
      <LogoutButton />
    </div>
  )
}
