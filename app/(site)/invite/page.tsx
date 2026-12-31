import { getVerifiedViewer } from '@/lib/auth/server'
import { RouteLink as Link } from '@/components/ui/route-link'
import { Invitation } from './invitation'

export const metadata = { title: 'Campus invitation', robots: { index: false } }

export default async function Invite() {
  const viewer = await getVerifiedViewer().catch(() => null)
  return (
    <div className="container-page my-12 max-w-xl space-y-5">
      <h1 className="text-3xl font-semibold tracking-tight">Campus invitation</h1>
      {viewer?.user ? (
        <Invitation />
      ) : (
        <>
          <p>
            Sign in with the exact email address your university invited. Then reopen the original invitation link.
          </p>
          <Link href="/login" className="text-link underline">
            Sign in
          </Link>
          <Link href="/register" className="ml-4 text-link underline">
            Create account
          </Link>
        </>
      )}
    </div>
  )
}
