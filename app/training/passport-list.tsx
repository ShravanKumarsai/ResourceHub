'use client'

import { useState } from 'react'
import { ChevronRight, BookOpenCheck, Search } from 'lucide-react'
import { Badge } from '@/components/status-badge'
import { RouteLink as Link } from '@/components/ui/route-link'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { EmptyState } from '@/components/page-header'
import { formatDateTime } from '@/lib/format'

export type Listing = { id: string; name: string; campus: string; status: string; expires?: string }

function guidance(status: string) {
  switch (status) {
    case 'Manage': return ['Manage', 'Publish a procedure or review training requests.', 'info'] as const
    case 'verified': return ['Verified', 'Check the current safety rules before use.', 'approved'] as const
    case 'pending': return ['Pending review', 'Check your assessment and review status.', 'pending'] as const
    case 'Expired': return ['Expired', 'Review the requirements for renewed clearance.', 'rejected'] as const
    case 'declined': return ['Declined', 'Check the procedure and contact the lab.', 'rejected'] as const
    default: return ['View safety rules', 'Check whether this equipment requires training.', 'info'] as const
  }
}

export function PassportList({ units }: { units: Listing[] }) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  if (!units.length) return <EmptyState icon={BookOpenCheck} title="No equipment linked yet"
    description="Equipment appears here when your university grants access. Check your applications or find a campus to join."
    action={<Link href="/access" className="inline-flex min-h-11 items-center font-semibold text-link underline">View applications</Link>} />

  const states = [...new Set(units.map(unit => unit.status))]
  const matches = units.filter(unit => (!status || unit.status === status) &&
    [unit.name, unit.campus].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  return <>
    <div className="surface-panel flex flex-wrap items-end gap-3 p-4 text-sm font-medium">
      <label className="grid min-w-0 flex-1 basis-56 gap-2">
        Equipment or campus
        <span className="relative">
          <Search aria-hidden className="pointer-events-none absolute top-3.5 left-3 size-4 text-ink-muted" />
          <Input type="search" value={query} placeholder="Find equipment" onChange={e => setQuery(e.target.value)} className="h-11 pl-9" />
        </span>
      </label>
      <label className="grid min-w-0 basis-full gap-2 lg:basis-56">
        Training status
        <NativeSelect value={status} onChange={e => setStatus(e.target.value)} className="h-11">
          <option value="">All statuses</option>
          {states.map(value => <option key={value} value={value}>{guidance(value)[0]}</option>)}
        </NativeSelect>
      </label>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <h2 aria-live="polite" className="font-semibold">{matches.length} of {units.length} equipment records</h2>
      {(query || status) && <button type="button" className="min-h-11 font-medium text-link underline" onClick={() => { setQuery(''); setStatus('') }}>Clear filters</button>}
    </div>
    {!matches.length && <p className="text-sm text-ink-muted">No matches. Try another campus or clear your filters.</p>}
    <ul className="surface-panel divide-y divide-line empty:hidden">
      {matches.map(unit => {
        const [label, hint, tone] = guidance(unit.status)
        return <li key={unit.id}>
          <Link className="group flex items-center gap-3 rounded-xl p-4 hover:bg-surface motion-safe:transition-colors sm:p-5" href={'/training?id=' + unit.id}>
            <div className="grid min-w-0 flex-1 gap-3 lg:grid-cols-2 lg:items-center">
              <div><span className="text-sm text-ink-muted">{unit.campus}</span><strong className="block text-lg tracking-tight">{unit.name}</strong></div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={tone}>{label}</Badge>
                  {unit.expires && <span className="text-xs text-ink-muted">{unit.status === 'Expired' ? 'Expired' : 'Until'} {formatDateTime(unit.expires)}</span>}
                </div>
                <p className="mt-1 text-sm text-ink-muted">{hint}</p>
              </div>
            </div>
            <ChevronRight className="size-5 shrink-0 text-link motion-safe:transition-transform motion-safe:group-hover:translate-x-1" aria-hidden />
          </Link>
        </li>
      })}
    </ul>
  </>
}
