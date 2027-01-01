'use client'

import { useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { createClient } from '@/lib/supabase/client'
import { firstPage, readPage, type Query, type QueuePage } from '@/app/bookings/workspace'

export function useBookingWorkspace(manager: boolean, initial: QueuePage | null) {
  const params = useSearchParams()
  const id = params.get('booking')
  const target = id && /^[a-f0-9-]{36}$/i.test(id) ? id : ''
  const [page, setPage] = useState(initial)
  const [query, setQuery] = useState(firstPage)
  const [search, setSearch] = useState(target)
  useEffect(() => { setSearch(target) }, [target])
  useEffect(() => {
    if (target && query.search === target && page?.rows.some(row => row.id === target)) {
      document.getElementById('booking-' + target)?.scrollIntoView({ block: 'center' })
    }
  }, [page, target, query.search])
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(!initial)
  const [version, setVersion] = useState(0)
  const [now, setNow] = useState(() => initial ? Date.parse(initial.clock) : Date.now())
  const lastRead = useRef(0)
  const refresh = useCallback(() => setVersion(n => n + 1), [])
  const filter = useCallback((changes: Partial<Query>) => {
    setQuery(q => ({ ...q, cursors: [], ...changes }))
  }, [])

  useEffect(() => {
    if (search === query.search) return
    const timer = setTimeout(() => filter({ search }), 250)
    return () => clearTimeout(timer)
  }, [filter, search, query.search])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    function check() {
      if (!document.hidden && Date.now() - lastRead.current > 5000) {
        clearTimeout(timer)
        timer = setTimeout(refresh, 200)
      }
    }
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', refresh)
    window.addEventListener('resourcehub:incoming', check)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('online', refresh)
      window.removeEventListener('resourcehub:incoming', check)
    }
  }, [refresh])

  useEffect(() => {
    lastRead.current = Date.now()
    if (initial && query === firstPage && !version) return
    const abort = new AbortController()
    async function load() {
      setBusy(true)
      try {
        const next = await readPage(createClient(), manager, query, abort.signal)
        if (abort.signal.aborted) return
        if (!next.rows.length && query.cursors.length) {
          filter({ cursors: query.cursors.slice(0, -1) })
          return
        }
        setPage(next)
        setNow(Date.now())
        setError(false)
      } catch {
        if (!abort.signal.aborted) setError(true)
      } finally {
        if (!abort.signal.aborted) setBusy(false)
      }
    }
    void load()
    return () => abort.abort()
  }, [query, version, manager, initial, filter])

  useEffect(() => {
    if (!page) return
    const times = [
      ...page.rows.filter(b => b.status === 'approved' || b.status === 'pending')
        .flatMap(b => [b.startsAt, b.endsAt, b.preferredStart, ...(b.backups ?? []).map(c => c.start)]),
      ...(page.waiting ?? []).flatMap(w => [w.offer_expires_at, w.starts_at]),
    ].map(s => s ? Date.parse(s) : 0).filter(t => t > now)
    if (!times.length) return
    const timer = setTimeout(() => {
      setNow(Date.now())
      if (!document.hidden) refresh()
    }, Math.min(2147483647, Math.max(50, Math.min(...times) - Date.now() + 50)))
    return () => clearTimeout(timer)
  }, [page, now, refresh])

  const rows = page?.rows ?? []
  const resourceNames = Object.fromEntries(rows.map(b => [b.resourceId, b.resourceName]))
  const counts = page?.counts ?? {}
  const next = page?.next
  const { cursors } = query
  const paging = <nav aria-label="Booking pages" className="flex flex-wrap items-center justify-between gap-2">
    <div role="status" className="text-sm text-ink-muted">
      {error ? <><span role="alert">Refresh failed. {page && 'Showing the last successful result.'}</span>
        <Button variant="link" onClick={refresh}>Try again</Button></>
        : busy ? 'Updating…' : page && (page.count ? `${cursors.length * 12 + 1}–${cursors.length * 12 + rows.length} of ${page.count}` : 'No matching bookings')}
    </div>
    {(cursors.length > 0 || next) && <div className="flex gap-2">
      <Button variant="outline" disabled={busy || !cursors.length} onClick={() => filter({ cursors: cursors.slice(0, -1) })}>Previous</Button>
      <Button variant="outline" disabled={busy || !next} onClick={() => next && filter({ cursors: [...cursors, next] })}>Next</Button>
    </div>}
  </nav>

  return { rows, resourceNames, page, query, filter, refresh, now, paging, counts, search, setSearch, busy }
}
