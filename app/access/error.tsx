'use client'

import { RouteLink as Link } from '@/components/ui/route-link'
import { Button } from '@/components/ui/button'

export default function ApplicationsError({ retry }: { retry: () => void }) {
  return <main className="container-page space-y-4 py-12">
    <h1 className="text-2xl font-semibold">Applications are unavailable</h1>
    <p role="alert">We couldn’t load your access details. Please try again.</p>
    <Button onClick={retry}>Try again</Button>
    <Link className="ml-4 text-sm font-medium text-link underline" href="/auth/status">Workspaces</Link>
  </main>
}
