'use client'

import { selectionTransition } from '@/lib/ui/selection-transition'
import { useState, useEffect } from 'react'
import { Copy, Share2, FolderOpen } from 'lucide-react'
import { MAX_SHORTLIST, shortlistHref } from '@/lib/resources/resource-id'
import { RouteLink as Link } from '@/components/ui/route-link'
import type { Resource } from '@/lib/types'
import { REQUEST_STATUS, plannedTimes, catalogueQuery, type Filters, type Opening, type SearchPage } from '@/lib/resources/catalogue'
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
  const [open,setOpen]=useState(false)
  if (!items.length) return (
    <Link href="/explore/compare" className="text-teal inline-flex min-h-11 items-center gap-2 text-sm font-medium hover:underline">
      <FolderOpen aria-hidden className="size-4" /> Project shortlists
    </Link>
  )
  const ids = items.map(r => r.id)
  return (
    <div className="compare-dock bg-card border-line sticky top-20 z-20 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 shadow-sm">
      <p role="status" className="text-sm font-medium">
        {items.length === 1 ? 'Select one more to compare' : items.length + ' of ' + MAX_SHORTLIST + ' selected'}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Link className="text-teal inline-flex min-h-11 items-center px-1 text-sm font-medium hover:underline"
          href={shortlistHref(ids)}>Save to project</Link>
        <Button variant="ghost" onClick={() => setItems([])}>Clear</Button>
        <Dialog open={open} onOpenChange={next=>{
          if(next) selectionTransition(()=>setOpen(true))
          else setOpen(false)
        }}>
          <DialogTrigger render={<Button disabled={items.length < 2} />}>Compare</DialogTrigger>
          <DialogContent className="compare-window max-h-[90dvh] min-w-0 grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-4xl">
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

type Fit = {
  allowed: boolean
  rate: number | null
  slot: Opening | null
  setup: number
  day: string
  days: number | null
  prep: string | null
  training: boolean
}

// Only the IDs are shared. Resolve each visitor’s own rates and schedule when
// they open a comparison, including selections retained from another page.
function useComparison(ids: string, filters?: Filters) {
  const [result, setResult] = useState<{ key: string; data: Record<string, Fit | null> }>()
  const { date = '', start = '', until = '', minutes = 60 } = filters ?? {}
  const key = [ids,date,start,until,minutes].join('|')
  useEffect(() => {
    let stop: (() => void) | undefined
    const request = new AbortController()
    async function load() {
      const { createClient } = await import('@/lib/supabase/client')
      if (request.signal.aborted) return
      const client = createClient()
      const { data } = client.auth.onAuthStateChange(event => {
        if (event === 'SIGNED_OUT' || event === 'SIGNED_IN') {
          request.abort()
          setResult({ key, data: {} })
        }
      })
      stop = () => data.subscription.unsubscribe()
      const entries = await Promise.all(ids.split(',').map(async id => {
        const { data } = await client.rpc('catalogue_fit', {
          p_resource:id, p_day:date || null, p_from:start || null, p_until:until || null, p_minutes:minutes,
        }).abortSignal(request.signal)
        return [id, data as Fit | null] as const
      }))
      if (!request.signal.aborted) setResult({ key, data: Object.fromEntries(entries) })
    }
    void load().catch(() => {
      if (!request.signal.aborted) setResult({ key, data: {} })
    })
    return () => { request.abort(); stop?.() }
  }, [ids,key,date,start,until,minutes])
  return result?.key === key ? result.data : undefined
}

export function ComparisonTable({ items, basePath = '/resources',filters,openings }: {items: Resource[]; basePath?: string; filters?: Filters; openings?: SearchPage['openings']}) {
  const specs = Array.from(new Set(items.flatMap(r => r.specs.map(s => s.label))))
  const rows = properties.concat(specs.map((name): [string, (r: Resource) => string] =>
    [name, r => r.specs.find(s => s.label === name)?.value ?? '']))
  const checks = useComparison(items.map(r => r.id).join(','), filters)
  const minutes = filters?.minutes ?? 60
  const fallback = checks ? 'Check listing' : 'Checking…'
  function destination(r: Resource) {
    const fit = checks?.[r.id]
    const slot = fit?.slot ?? openings?.[r.id]
    const params = filters ? plannedTimes({ ...filters, date: filters.date || fit?.day || '' }, slot) : new URLSearchParams()
    if (filters) params.set('from', catalogueQuery(filters))
    return basePath + '/' + r.id + (params.size ? '?' + params : '')
  }
  rows.unshift(
    ['Eligible time · ' + (filters?.date || 'Today') + ' IST', r => {
      const fit = checks?.[r.id]
      if (!fit) return fallback
      if (!fit.allowed) return 'Sign in or request access'
      const o = fit.slot
      return !o || o.kind === 'none' ? 'No eligible opening' : (o.kind === 'nearby' ? 'Nearby · ' : '') + o.start + '–' + o.end
    }],
    ['Your estimate · ' + minutes + ' min', r => {
      if (minutes > r.maxDurationHours * 60) return 'Exceeds limit'
      const rate = checks?.[r.id]?.rate
      return rate == null ? fallback : formatINR(rate * minutes / 60) + ' · ' + formatPrice(rate)
    }],
    ['Setup buffer', r => {
      const setup = checks?.[r.id]?.setup
      return setup == null ? fallback : setup ? setup + ' min' : 'None'
    }],
    ['Access review target', r => {
      const days = checks?.[r.id]?.days
      return days == null ? fallback : days + (days === 1 ? ' day' : ' days')
    }],
    ['Training check', r => checks?.[r.id] ? checks[r.id]?.training ? 'Required' : 'No requirement listed' : fallback],
    ['Sample preparation', r => checks?.[r.id]?.prep?.replace(/^sample prep(aration)?:/i,'').trim() || 'See listing'],
  )
  return (
    <div className="min-w-0">
      <p role="status" className="mb-3 text-xs leading-5 text-ink-muted">{checks
        ? 'Your times and prices are private. Shared links contain listing IDs only.'
        : 'Checking your eligible times and prices…'}</p>
      <ul aria-label="Equipment comparison" className="space-y-3 sm:hidden">
        {items.map(r => <li key={r.id} className="rounded-xl border border-line p-3 text-sm wrap-anywhere">
          <Link className="inline-flex min-h-11 items-center font-semibold text-link underline" href={destination(r)}>{r.name}</Link>
          <dl>{rows.map(([label, value], i) => (
            <div key={i} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-2 border-t border-line py-2">
              <dt className="text-xs text-ink-muted">{label}</dt>
              <dd>{value(r) || 'Not specified'}</dd>
            </div>
          ))}</dl>
        </li>)}
      </ul>
      <div tabIndex={0} role="region" aria-label="Equipment comparison" className="hidden overflow-auto rounded-lg border focus-visible:ring-2 focus-visible:ring-action sm:block">
      <table className="w-full border-collapse text-left text-sm wrap-anywhere">
        <thead className="bg-surface">
          <tr>
            <th scope="col" className="p-3">Resource</th>
            {items.map(r => (
              <th key={r.id} scope="col" className="min-w-44 p-3">
                <Link className="text-teal underline underline-offset-2" href={destination(r)}>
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
