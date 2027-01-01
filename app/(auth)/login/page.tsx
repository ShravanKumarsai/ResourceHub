import { returnPath } from '@/lib/auth/return-path'
import { accessIntent, bookingIntent } from '@/lib/auth/intent'
import type { Metadata } from 'next'
import { LoginForm } from '@/components/auth/login-form'
import { isWorkspace } from '@/lib/auth/access'
import { getOptionalSupabaseConfig } from '@/lib/supabase/config'

export const metadata: Metadata = { title: 'Log in' }

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; workspace?: string; resource?: string; auth_error?: string }>
}) {
  const params = await searchParams
  const { workspace, auth_error } = params
  return (
    <LoginForm
      nextPath={returnPath(params.next)}
      initialWorkspace={isWorkspace(workspace) ? workspace : undefined}
      intent={bookingIntent(params)}
      application={accessIntent(params)}
      verificationFailed={Boolean(auth_error)}
      google={process.env.RESOURCEHUB_GOOGLE_LOGIN === 'true'}
      microsoft={process.env.RESOURCEHUB_MICROSOFT_LOGIN === 'true'}
      configured={Boolean(getOptionalSupabaseConfig())}
    />
  )
}
