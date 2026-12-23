'use client'

import { RouteLink as Link } from '@/components/ui/route-link'
import { useEffect, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { isResourceId } from '@/lib/resources/resource-id'
import type { Resource } from '@/lib/types'

const HISTORY = 'resourcehub:public-visits:v1'
const DISABLED = 'resourcehub:hide-history'

function visits(): string[] {
  try {
    if (sessionStorage.getItem(DISABLED)) return []
    const ids: unknown = JSON.parse(sessionStorage.getItem(HISTORY) || '[]')
    return Array.isArray(ids) ? ids.filter(isResourceId).slice(0,4) : []
  } catch {
    return []
  }
}

// Only public resource identifiers are retained, scoped to this browser tab.
export function RecordVisit({id}: {id: string}) {
  useEffect(() => {
    try {
      if (!sessionStorage.getItem(DISABLED)) {
        sessionStorage.setItem(HISTORY, JSON.stringify([id,...visits().filter(v => v !== id)].slice(0,4)))
      }
    } catch { /* Storage may be disabled. */ }
  }, [id])
  return null
}

function ListingLinks({items}: {items: Resource[]}) {
  return (
    <ul className="mt-3 grid gap-3 sm:grid-cols-2">
      {items.map(r => (
        <li key={r.id}>
          <Link className="border-line hover:bg-surface flex h-full items-center justify-between gap-3 rounded-xl border p-4 text-sm" href={'/resources/'+r.id}>
            <span className="wrap-anywhere">
              <strong className="block font-medium">{r.name}</strong>
              <span className="text-ink-muted">{r.institution} · {r.location}</span>
            </span>
            <ArrowUpRight aria-hidden className="text-teal size-4 shrink-0" />
          </Link>
        </li>
      ))}
    </ul>
  )
}

export function RecentlyViewed() {
  const [history, setHistory] = useState<{recent: Resource[]; suggestions: Resource[]} | null>(null)
  useEffect(() => {
    const ids = visits()
    if (!ids.length) return
    const controller = new AbortController()
    const params = new URLSearchParams()
    ids.forEach(id => params.append('id',id))
    fetch('/explore/recent?' + params, { signal: controller.signal, cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (!controller.signal.aborted && data?.recent?.length) setHistory(data) })
      .catch(() => { /* This optional section can be omitted when offline. */ })
    return () => controller.abort()
  }, [])
  if (!history) return null
  return (
    <section className="mt-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">Recently viewed in this tab</h2>
        <button className="text-teal min-h-11 text-sm font-medium hover:underline" onClick={() => {
          try {
            sessionStorage.removeItem(HISTORY)
            sessionStorage.setItem(DISABLED,'1')
          } catch { /* Session storage unavailable. */ }
          setHistory(null)
        }}>Clear and pause for this tab</button>
      </div>
      <ListingLinks items={history.recent} />
      {history.suggestions.length > 0 && (
        <>
          <h3 className="mt-6 text-lg font-medium">More in {history.suggestions[0].category}</h3>
          <ListingLinks items={history.suggestions} />
        </>
      )}
    </section>
  )
}
