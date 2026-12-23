import type { Metadata } from 'next'
import { ResetPasswordForm } from '@/components/auth/reset-password-form'
import { requireAuthenticatedUser } from '@/lib/auth/server'

export const metadata: Metadata = { title: 'Set a new password' }

export default async function ResetPasswordPage() {
  const { user } = await requireAuthenticatedUser('reset')
  return <ResetPasswordForm email={user.email} />
}
