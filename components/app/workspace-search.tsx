'use client'

import { useId, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { NAV } from '@/lib/nav'
import type { Role } from '@/lib/types'

// This list has at most ten workspace destinations. Keep it in the shell so
// the first tap can focus the field without waiting for another JS bundle.
export default function WorkspaceSearch({ role, close }: { role: Role; close: () => void }) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const listId = useId()
  const list = useRef<HTMLUListElement>(null)
  const router = useRouter()
  const term = query.trim()
  const needle = term.toLowerCase()
  const options = NAV[role].flatMap(group => group.items)
    .filter(item => item.label.toLowerCase().includes(needle))
  options.push({
    label: term ? 'Search equipment ' + term : 'Search equipment',
    icon: Search,
    href: (role === 'student' ? '/student/explore' : '/explore') + '?q=' + encodeURIComponent(term),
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
          autoFocus autoComplete="off" enterKeyHint="search" maxLength={120}
          className="min-w-0 flex-1 bg-transparent py-2 outline-none focus-visible:shadow-none"
          role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls={listId}
          aria-activedescendant={listId + '-' + index}
          aria-label="Find pages or search equipment" placeholder="Find pages or equipment"
          value={query}
          onChange={event => {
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
