'use client'

import { useState } from 'react'
import { Copy, Share2, FolderOpen } from 'lucide-react'
import { MAX_SHORTLIST, shortlistHref } from '@/lib/resources/resource-id'
import { RouteLink as Link } from '@/components/ui/route-link'
import type { Resource } from '@/lib/types'
import { REQUEST_STATUS, type Filters, type SearchPage } from '@/lib/resources/catalogue'
import { formatINR, formatPrice } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'

const properties: [string, (r: Resource) => string][] = [
  ['Institution', r => r.institution],
  ['Location', r => r.location],
  ['Operating status', r => r.underRepair ? 'Under maintenance' : REQUEST_STATUS[r.availability]],
  ['Base price', r => formatPrice(r.hourlyRate)],
  ['Approval', r => r.approval],
  ['Maximum session', r => r.maxDurationHours + ' h'],
  ['Training', r => r.training.join(' · ')],
  ['Eligibility', r => r.eligibility.join(' · ')],
  ['Safety', r => r.safety.join(' · ')],
]

export function Compare({ items, setItems, basePath, filters, openings }: {
  filters?: Filters
  openings?: SearchPage["openings"]
  items: Resource[]
  setItems: (items: Resource[]) => void
  basePath: string
}) {
  if (!items.length) return (
    <Link href="/explore/compare" className="text-teal inline-flex min-h-11 items-center gap-2 text-sm font-medium hover:underline">
      <FolderOpen aria-hidden className="size-4" /> Project shortlists
    </Link>
  )
  const ids = items.map(r => r.id)
  return (
    <div className="bg-card border-line sticky top-20 z-20 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 shadow-sm">
      <p role="status" className="text-sm font-medium">
        {items.length === 1 ? 'Select one more to compare' : items.length + ' of ' + MAX_SHORTLIST + ' selected'}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Link className="text-teal inline-flex min-h-11 items-center px-1 text-sm font-medium hover:underline"
          href={shortlistHref(ids)}>Save to project</Link>
        <Button variant="ghost" onClick={() => setItems([])}>Clear</Button>
        <Dialog>
          <DialogTrigger render={<Button disabled={items.length < 2} />}>Compare</DialogTrigger>
          <DialogContent className="max-h-[90dvh] min-w-0 grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-4xl">
            <DialogTitle>Compare resources</DialogTitle>
            <DialogDescription>Check each listing for current booking rules and available times.</DialogDescription>
            <ComparisonTable items={items} basePath={basePath} openings={openings} filters={filters} />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Link className="text-teal underline" href={shortlistHref(ids)}>Open research shortlist</Link>
              <ShareShortlist ids={ids} />
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  )
}

export function ComparisonTable({ items, basePath = '/resources',filters,openings }: {items: Resource[]; basePath?: string; filters?: Filters; openings?: SearchPage['openings']}) {
  const specs = Array.from(new Set(items.flatMap(r => r.specs.map(s => s.label))))
  const rows = properties.concat(specs.map((name): [string, (r: Resource) => string] =>
    [name, r => r.specs.find(s => s.label === name)?.value ?? '']))
  if (filters?.date) rows.unshift(
    ['Time · '+filters.date,r=>{
      const o = openings?.[r.id]
      return !o ? 'Check schedule' : o.kind==='none' ? 'No opening' : (o.kind==='nearby'?'Nearby · ':'')+o.start+'–'+o.end+' IST'
    }],
    ['Base estimate · '+filters.minutes+' min',r=>filters.minutes>r.maxDurationHours*60?'Exceeds limit':formatINR(r.hourlyRate*filters.minutes/60)],
  )
  return (
    <div tabIndex={0} role="region" aria-label="Equipment comparison" className="overflow-auto rounded-lg border">
      <table className="w-full border-collapse text-left text-sm wrap-anywhere">
        <thead className="bg-surface">
          <tr>
            <th scope="col" className="p-3">Resource</th>
            {items.map(r => (
              <th key={r.id} scope="col" className="min-w-44 p-3">
                <Link className="text-teal underline underline-offset-2" href={basePath+'/'+r.id}>
                  {r.name} · {r.location}
                </Link>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, value], i) => (
            <tr key={i} className="border-t align-top">
              <th scope="row" className="bg-surface sticky left-0 min-w-24 p-3 text-xs">{label}</th>
              {items.map(r => <td key={r.id} className="p-3">{value(r) || 'Not specified'}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function ShareShortlist({ ids }: {ids: string[]}) {
  const [manual, setManual] = useState('')
  const [status, setStatus] = useState('')
  async function share(native: boolean) {
    const url = new URL(shortlistHref(ids), window.location.origin).href
    setStatus('')
    setManual('')
    if (native && navigator.share) {
      try {
        await navigator.share({title: 'ResourceHub research shortlist', url})
        return
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      setStatus('Shortlist link copied')
    } catch {
      setManual(url)
      setStatus('Select and copy this link')
    }
  }
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => void share(false)}><Copy aria-hidden /> Copy link</Button>
        <Button onClick={() => void share(true)}><Share2 aria-hidden /> Share</Button>
      </div>
      <p role="status" className="text-ink-muted mt-1 text-sm">{status}</p>
      {manual && <input aria-label="Shortlist link" readOnly className="border-line w-full rounded-md border p-2 text-sm"
        value={manual} onFocus={e => e.currentTarget.select()} />}
    </div>
  )
}
