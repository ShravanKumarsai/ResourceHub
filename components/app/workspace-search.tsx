'use client'

import { createClient } from '@/lib/supabase/client'
import { firstPage, readPage } from '@/app/bookings/workspace'
import type { Mine } from '@/app/access/model'
import { useEffect, useId, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { NAV } from '@/lib/nav'
import type { Role } from '@/lib/types'

export default function WorkspaceSearch({ role, close, publicMode = false }: { role: Role; close: () => void; publicMode?: boolean }) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const listId = useId()
  const list = useRef<HTMLUListElement>(null)
  const router = useRouter()
  const term = query.trim()
  const needle = term.toLowerCase()
  const [results, setResults] = useState<{ label: string; href: string }[]>([])
  useEffect(() => {
    if (publicMode || term.length < 2) return
    const abort = new AbortController()
    const timer = setTimeout(async () => {
      const client = createClient()
      const [bookings, cases, equipment] = await Promise.all([
        role === 'institution' ? null : readPage(client, role === 'owner', { ...firstPage, search: term }, abort.signal).catch(() => null),
        client.rpc('case_workflow', { p_action: 'mine', p_data: { page: 1 } }).abortSignal(abort.signal),
        client.from('resources').select('id,name').eq('listed', true).is('archived_at', null)
          .ilike('name', '%' + term.replace(/[%_]/g, '') + '%').limit(4).abortSignal(abort.signal),
      ])
      if (abort.signal.aborted) return
      const mine = cases.data as unknown as Mine | null
      setResults([
        ...(bookings?.rows || []).slice(0, 4).map(b => ({
          label: 'Booking · ' + b.resourceName + ' · ' + b.date + ' ' + b.start,
          href: (role === 'owner' ? '/owner/requests' : '/student/bookings') + '?booking=' + b.id + '#booking-' + b.id,
        })),
        ...(mine?.applications || []).filter(a => [a.kind, a.status, a.id, a.details.name].join(' ').toLowerCase().includes(needle))
          .slice(0, 3).map(a => ({ label: 'Application · ' + a.kind + ' · ' + a.status, href: '/access?case=' + a.id })),
        ...(equipment.data || []).map(r => ({ label: 'Equipment · ' + r.name, href: (role === 'student' ? '/student/explore/' : '/resources/') + r.id })),
      ])
    }, 220)
    return () => { clearTimeout(timer); abort.abort() }
  }, [term, needle, role, publicMode])
  const destinations = publicMode ? [
    { href: '/explore', label: 'Explore resources', icon: Search },
    { href: '/discover', label: 'Research discovery', icon: Search },
    { href: '/universities', label: 'University directory', icon: Search },
    { href: '/preferences', label: 'Reading and installation', icon: Search },
    { href: '/offline', label: 'Offline reference', icon: Search },
    { href: '/auth/status', label: 'My workspaces', icon: Search },
  ] : NAV[role].flatMap(group => group.items)
  const options = destinations
    .filter(item => item.label.toLowerCase().includes(needle))
  options.push({
    label: term ? 'Search equipment ' + term : 'Search equipment',
    icon: Search,
    href: (!publicMode && role === 'student' ? '/student/explore' : '/explore') + '?q=' + encodeURIComponent(term),
  })

  options.push(...results.map(item => ({ ...item, icon: Search })))

  function navigate(href: string) {
    close()
    router.push(href)
  }

  return (
    <div className="min-w-0">
      <label className="flex min-h-11 items-center gap-2 rounded-lg border border-input px-3 focus-within:border-link focus-within:ring-2 focus-within:ring-link/20">
        <Search aria-hidden className="size-4 shrink-0 text-ink-muted" />
        <input
          autoFocus autoComplete="off" enterKeyHint="search" maxLength={120}
          className="min-w-0 flex-1 bg-transparent py-2 outline-none focus-visible:shadow-none"
          role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls={listId}
          aria-activedescendant={listId + '-' + index}
          aria-label="Find pages or search equipment" placeholder="Find pages or equipment"
          value={query}
          onChange={event => {
            setResults([])
            setQuery(event.target.value)
            setIndex(0)
            if (list.current) list.current.scrollTop = 0
          }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return
            if (event.key === 'Enter') {
              event.preventDefault()
              navigate(options[index].href)
            }
            if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
              event.preventDefault()
              const next = (index + (event.key === 'ArrowUp' ? -1 : 1) + options.length) % options.length
              setIndex(next)
              list.current?.children[next]?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
            }
          }}
        />
      </label>
      <ul ref={list} id={listId} role="listbox" aria-label="Search results"
          className="mt-2 max-h-[min(18rem,42dvh)] overflow-y-auto overscroll-contain">
        {options.map(({ label, href, icon: Icon }, i) => (
          <li key={href} id={listId + '-' + i} role="option" aria-selected={i === index}
              onPointerMove={event => { if (event.pointerType === 'mouse' && index !== i) setIndex(i) }}
              onMouseDown={event => event.preventDefault()}
              onClick={() => navigate(href)}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm wrap-anywhere aria-selected:bg-teal-soft aria-selected:text-link">
            <Icon aria-hidden className="size-4 shrink-0" />{label}
          </li>
        ))}
      </ul>
    </div>
  )
}
