import { MailOpen } from 'lucide-react'
import { UtilityPanel } from '@/components/site/utility-panel'
import { buttonVariants } from '@/components/ui/button'
import { getVerifiedViewer, requireAuthenticatedUser } from '@/lib/auth/server'
import { campusSetup } from '@/lib/resources/campus-setup'
import { accessHref } from '@/lib/auth/intent'
import { isUuid } from '@/lib/auth/access'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { AcceptInvite } from './accept'

export const metadata = { title: 'University invitation', robots: { index: false, follow: false } }

async function accept(form: FormData) {
  'use server'
  await requireAuthenticatedUser()
  const id = form.get('id')
  const result = isUuid(id) ? await campusSetup<{ kind: string; institution_id: string }>('accept', { id }) : null
  if (!result) redirect('/invite?result=unavailable')
  if (result.kind === 'student') redirect(accessHref('/access', { institution: result.institution_id, kind: 'student' }))
  redirect('/invite?result=pending')
}

export default async function Invitation({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const [{ result }, { user }] = await Promise.all([searchParams, getVerifiedViewer()])
  return <UtilityPanel title="University invitation" icon={<MailOpen />}>
      {result === 'pending' && user ? <p role="status">Your manager request went to the university for approval.</p>
        : result === 'unavailable' ? <p role="alert">Check your verified email and current membership. If the link has expired or was already used, contact your university.</p>
        : !user ? <>
          <p>Sign in with the invited address, verify your email and reopen your invitation link. The link expires after 72 hours.</p>
          <div className="flex flex-wrap gap-3">
            <Link className={buttonVariants()} href="/login">Sign in</Link>
            <Link className={buttonVariants({variant:"outline"})} href="/register">Create account</Link>
          </div>
        </> : <>
          <p>Continue as <strong className="wrap-anywhere">{user.email}</strong>. A student invitation opens an enrollment application. A manager invitation submits a request for campus review.</p>
          <AcceptInvite accept={accept} />
        </>}
  </UtilityPanel>
}
