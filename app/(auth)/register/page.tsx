import type { Metadata } from 'next'
import { accessIntent, bookingIntent } from '@/lib/auth/intent'
import { RegisterForm } from '@/components/auth/register-form'

export const metadata: Metadata = { title: 'Create account' }

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ resource?: string }> }) {
  const params = await searchParams
  return <RegisterForm intent={bookingIntent(params)} application={accessIntent(params)} />
}
