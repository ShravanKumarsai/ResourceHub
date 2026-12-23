import type { Metadata } from 'next'
import { LoginForm } from '@/components/auth/login-form'
import { isWorkspace, isUuid } from '@/lib/auth/access'
import { getOptionalSupabaseConfig } from '@/lib/supabase/config'

export const metadata: Metadata = { title: 'Log in' }

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string; resource?: string; auth_error?: string }>
}) {
  const { workspace, resource, auth_error } = await searchParams
  return (
    <LoginForm
      initialWorkspace={isWorkspace(workspace) ? workspace : undefined}
      resource={isUuid(resource) ? resource : undefined}
      verificationFailed={Boolean(auth_error)}
      google={process.env.RESOURCEHUB_GOOGLE_LOGIN === 'true'}
      microsoft={process.env.RESOURCEHUB_MICROSOFT_LOGIN === 'true'}
      configured={Boolean(getOptionalSupabaseConfig())}
    />
  )
}
