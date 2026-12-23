import type { Metadata } from 'next'
import { isUuid } from '@/lib/auth/access'
import { RegisterForm } from '@/components/auth/register-form'

export const metadata: Metadata = { title: 'Create account' }

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ resource?: string }> }) {
  const { resource } = await searchParams
  return <RegisterForm resource={isUuid(resource) ? resource : undefined} />
}
