'use client'
import { useActionState } from 'react'
import { RouteLink as Link } from '@/components/ui/route-link'
import { Input } from '@/components/ui/input'
import { ProgressButton } from '@/components/app/action-progress'
import { saveCampusAccess } from '@/app/institution/settings/actions'

export function CampusAccess({ campus }: { campus: {
  staff_mfa_required: boolean; review_days: number | null; support_email: string | null
} }) {
  const [message, submit, pending] = useActionState(saveCampusAccess, '')
  return <form action={submit} className="surface-panel space-y-4 p-5 text-sm">
    <h2 className="text-lg font-semibold">Campus support and staff access</h2>
    <p className="text-ink-muted">Use a shared campus inbox. The address and review target are public.</p>
    <div className="grid gap-4 sm:grid-cols-2">
      <label>Public support email<Input name="email" type="email" className="mt-2" maxLength={254} defaultValue={campus.support_email ?? ''} /></label>
      <label>Expected review time in days<Input name="days" className="mt-2" type="number" min={1} max={90} defaultValue={campus.review_days ?? ''} /></label>
    </div>
    <label className="flex min-h-11 items-center gap-3 font-medium">
      <input name="mfa" type="checkbox" className="size-5 accent-teal" defaultChecked={campus.staff_mfa_required} />
      Require an authenticator for managers and administrators
    </label>
    <p className="max-w-xl leading-6 text-ink-muted">
      <Link href="/institution/profile#account-security" className="text-teal underline">Verify your authenticator</Link> and arrange backup access before changing this policy.
      Staff without a device will need to enroll before continuing.
    </p>
    <ProgressButton type="submit" pending={pending} pendingLabel="Saving…">Save campus settings</ProgressButton>
    <p role="status">{message}</p>
  </form>
}
