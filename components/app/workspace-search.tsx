'use client'

import { createClient } from '@/lib/supabase/client'
import { firstPage, readPage } from '@/app/bookings/workspace'
import type { Mine } from '@/app/access/model'
import { useEffect, useId, useRef, useState } from 'react'
import { ArrowUpRight, CalendarCheck, ClipboardList, CornerDownLeft, Landmark, LayoutGrid, Microscope, Search, SlidersHorizontal, WifiOff } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { NAV, relatedStudentPages, type NavItem } from '@/lib/nav'
import type { NavigationRole } from '@/lib/nav'

export default function WorkspaceSearch({ role, close, publicMode = false }: { role: NavigationRole; close: () => void; publicMode?: boolean }) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const listId = useId()
  const list = useRef<HTMLUListElement>(null)
  const router = useRouter()
  const term = query.trim()
  const needle = term.toLowerCase()
  const [results, setResults] = useState<NavItem[]>([])
  useEffect(() => {
    if (publicMode || term.length < 2) return
    const abort = new AbortController()
    const timer = setTimeout(async () => {
      const client = createClient()
      const [bookings, cases, equipment] = await Promise.all([
        role === 'institution' || role === 'personal' ? null : readPage(client, role === 'owner', { ...firstPage, search: term }, abort.signal).catch(() => null),
        client.rpc('case_workflow', { p_action: 'mine', p_data: { page: 1 } }).abortSignal(abort.signal),
        client.from('resources').select('id,name').eq('listed', true).is('archived_at', null)
          .ilike('name', '%' + term.replace(/[%_]/g, '') + '%').limit(4).abortSignal(abort.signal),
      ])
      if (abort.signal.aborted) return
      const mine = cases.data as unknown as Mine | null
      setResults([
        ...(bookings?.rows || []).slice(0, 4).map(b => ({
          icon: CalendarCheck, label: 'Booking · ' + b.resourceName + ' · ' + b.date + ' ' + b.start,
          href: (role === 'owner' ? '/owner/requests' : '/student/bookings') + '?booking=' + b.id + '#booking-' + b.id,
        })),
        ...(mine?.applications || []).filter(a => [a.kind, a.status, a.id, a.details.name].join(' ').toLowerCase().includes(needle))
          .slice(0, 3).map(a => ({ icon: ClipboardList, label: 'Application · ' + a.kind + ' · ' + a.status, href: '/access?case=' + a.id })),
        ...(equipment.data || []).map(r => ({ icon: Microscope, label: 'Equipment · ' + r.name, href: (role === 'student' ? '/student/explore/' : '/resources/') + r.id })),
      ])
    }, 220)
    return () => { clearTimeout(timer); abort.abort() }
  }, [term, needle, role, publicMode])
  const destinations: NavItem[] = publicMode ? [
    { href: '/explore', label: 'Explore resources', icon: Search },
    { href: '/discover', label: 'Research discovery', icon: Microscope },
    { href: '/universities', label: 'University directory', icon: Landmark },
    { href: '/preferences', label: 'Reading and installation', icon: SlidersHorizontal },
    { href: '/offline', label: 'Offline reference', icon: WifiOff },
    { href: '/auth/status', label: 'My workspaces', icon: LayoutGrid },
  ] : NAV[role].flatMap(group => group.items).concat(role === 'student' ? relatedStudentPages : [])
  const options = destinations
    .filter(item => item.label.toLowerCase().includes(needle))
  options.push({
    label: term ? 'Search equipment ' + term : 'Search equipment',
    icon: Search,
    href: (!publicMode && role === 'student' ? '/student/explore' : '/explore') + '?q=' + encodeURIComponent(term),
  })

  options.push(...results)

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
      <div className="mt-4 flex items-center justify-between gap-2 text-xs text-ink-muted">
        <span aria-live="polite">{term ? options.length + (options.length === 1 ? ' result' : ' results') : 'Quick links'}</span>
        <span className="hidden items-center gap-2 sm:flex" aria-hidden>↑ ↓ Navigate <CornerDownLeft className="ml-1 size-3"/> Open</span>
      </div>
      <ul ref={list} id={listId} role="listbox" aria-label="Search results"
          className="mt-2 max-h-[min(18rem,42dvh)] overflow-y-auto overscroll-contain">
        {options.map(({ label, href, icon: Icon }, i) => (
          <li key={href} id={listId + '-' + i} role="option" aria-selected={i === index}
              onPointerMove={event => { if (event.pointerType === 'mouse' && index !== i) setIndex(i) }}
              onMouseDown={event => event.preventDefault()}
              onClick={() => navigate(href)}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm wrap-anywhere aria-selected:bg-teal-soft aria-selected:text-link">
            <Icon aria-hidden className="size-4 shrink-0" /><span className="min-w-0 flex-1">{label}</span>
            {i === index && <ArrowUpRight className="size-4 shrink-0" aria-hidden/>}
          </li>
        ))}
      </ul>
    </div>
  )
}
