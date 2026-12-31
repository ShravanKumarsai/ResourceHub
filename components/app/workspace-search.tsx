'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { Search, CalendarCheck, ClipboardList, FlaskConical } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { NAV } from '@/lib/nav'
import type { Role } from '@/lib/types'

type Hit = { kind: 'booking' | 'resource' | 'application'; id: string; name: string }

// Local commands appear immediately. Only query authorized records after a pause.
export default function WorkspaceSearch({
  role,
  close,
  publicMode,
}: {
  publicMode?: boolean
  role: Role
  close: () => void
}) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const listId = useId()
  const list = useRef<HTMLUListElement>(null)
  const router = useRouter()
  const term = query.trim()
  const needle = term.toLowerCase()
  const [matches, setMatches] = useState<Hit[]>([])
  useEffect(() => {
    if (term.length < 2) return
    const abort = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const { createClient } = await import('@/lib/supabase/client')
        const { data, error } = await createClient()
          .rpc('safety_center', { p_action: 'find', p_data: { q: term } })
          .abortSignal(abort.signal)
        if (!error && !abort.signal.aborted && Array.isArray(data)) setMatches(data as unknown as Hit[])
      } catch {
        /* Local navigation stays available offline. */
      }
    }, 220)
    return () => {
      clearTimeout(timer)
      abort.abort()
    }
  }, [term])
  const options = NAV[role]
    .flatMap((group) => group.items)
    .map((item) => (publicMode && item.href === '/student/explore' ? { ...item, href: '/explore' } : item))
    .filter((item) => item.label.toLowerCase().includes(needle))
  for (const hit of matches) {
    if (hit.kind === 'booking' && role !== 'student') continue
    options.push({
      label: hit.kind[0].toUpperCase() + hit.kind.slice(1) + ' · ' + hit.name,
      icon: hit.kind === 'booking' ? CalendarCheck : hit.kind === 'application' ? ClipboardList : FlaskConical,
      href:
        hit.kind === 'booking'
          ? '/student/bookings?booking=' + hit.id
          : hit.kind === 'application'
            ? '/access?case=' + hit.id + '#application-' + hit.id
            : '/resources/' + hit.id,
    })
  }
  options.push({
    label: term ? 'Search equipment ' + term : 'Search equipment',
    icon: Search,
    href: (role === 'student' && !publicMode ? '/student/explore' : '/explore') + '?q=' + encodeURIComponent(term),
  })

  function navigate(href: string) {
    close()
    router.push(href)
  }

  return (
    <div className="min-w-0">
      <label className="flex min-h-11 items-center gap-2 rounded-lg border border-input px-3 focus-within:border-link focus-within:ring-2 focus-within:ring-link/20">
        <Search aria-hidden className="size-4 shrink-0 text-ink-muted" />
        <input
          autoFocus
          autoComplete="off"
          enterKeyHint="search"
          maxLength={120}
          className="min-w-0 flex-1 bg-transparent py-2 outline-none focus-visible:shadow-none"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={listId + '-' + index}
          aria-label="Find pages or search equipment"
          placeholder="Pages, bookings, applications or equipment"
          value={query}
          onChange={(event) => {
            if (event.target.value.trim() !== term) setMatches([])
            setQuery(event.target.value)
            setIndex(0)
            if (list.current) list.current.scrollTop = 0
          }}
          onKeyDown={(event) => {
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
      <ul
        ref={list}
        id={listId}
        role="listbox"
        aria-label="Search results"
        className="mt-2 max-h-[min(18rem,42dvh)] overflow-y-auto overscroll-contain"
      >
        {options.map(({ label, href, icon: Icon }, i) => (
          <li
            key={href}
            id={listId + '-' + i}
            role="option"
            aria-selected={i === index}
            onPointerMove={(event) => {
              if (event.pointerType === 'mouse' && index !== i) setIndex(i)
            }}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => navigate(href)}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm wrap-anywhere aria-selected:bg-teal-soft aria-selected:text-link"
          >
            <Icon aria-hidden className="size-4 shrink-0" />
            {label}
          </li>
        ))}
      </ul>
    </div>
  )
}
