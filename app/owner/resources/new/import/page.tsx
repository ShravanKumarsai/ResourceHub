import type { Metadata } from 'next'
import { RouteLink as Link } from '@/components/ui/route-link'
import { ArrowLeft } from 'lucide-react'
import { listResourceOwnerMemberships } from '@/lib/resources/queries'
import { DraftImport } from '@/components/owner/draft-import'

export const metadata: Metadata = { title: 'Import resource drafts' }

export default async function Page() {
  const memberships = await listResourceOwnerMemberships()
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link className="inline-flex min-h-11 items-center gap-2 text-sm text-teal" href="/owner/resources">
        <ArrowLeft size={16} aria-hidden /> My resources
      </Link>
      <h1 className="text-3xl font-semibold tracking-tight">Import resource drafts</h1>
      {memberships.length ? <DraftImport memberships={memberships} /> : <p>An active manager membership is required.</p>}
    </div>
  )
}
