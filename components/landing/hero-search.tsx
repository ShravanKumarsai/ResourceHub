'use client'

import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useRef, useState, useTransition } from 'react'
import { Search, X, ArrowRight, ChevronDown, LoaderCircle } from 'lucide-react'
import { CATEGORIES } from '@/lib/types'
import styles from './landing.module.css'

const suggestions = ['3D printer', 'Robotic arm', 'CNC mill']

export function HeroSearch() {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [pending, startTransition] = useTransition()
  const input = useRef<HTMLInputElement>(null)

  function clear() {
    setQuery('')
    input.current?.focus()
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const params = new URLSearchParams()
    if (query.trim()) params.set('q', query.trim())
    if (category) params.set('category', category)
    startTransition(() => router.push(params.size ? `/explore?${params}` : '/explore'))
  }

  return (
    <div className="mt-8">
      <form action="/explore" role="search" aria-label="Find resources" className={styles.search} onSubmit={submit}>
        <label className="flex min-w-0 flex-1 items-center gap-3">
          <Search className="size-5 shrink-0 text-ink-muted" aria-hidden />
          <input
            ref={input}
            aria-label="Search equipment and spaces"
            autoComplete="off"
            placeholder="Search equipment, labs..."
            name="q"
            value={query}
            maxLength={120}
            onKeyDown={e => {
              if (e.key === 'Escape' && !e.nativeEvent.isComposing) clear()
            }}
            onChange={e => setQuery(e.currentTarget.value)}
            className="h-11 w-full min-w-0 outline-none placeholder:text-ink-muted focus-visible:outline-none sm:text-[15px]"
          />
        </label>
        {query && (
          <button type="button" onClick={clear} aria-label="Clear search" className="grid size-8 place-items-center rounded-full hover:bg-surface">
            <X size={16} />
          </button>
        )}
        <div className={styles.category}>
          <select
            name="category"
            className="w-full appearance-none truncate pr-6 text-sm font-medium"
            value={category}
            onChange={event => setCategory(event.target.value)}
            aria-label="Category"
            title={category || 'All categories'}
          >
            <option value="">All categories</option>
            {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          <ChevronDown size={16} aria-hidden className="pointer-events-none absolute right-0" />
        </div>
        <button className={styles.submit} type="submit" disabled={pending} aria-busy={pending} aria-label="Search">
          <span className="hidden sm:inline">Search</span>
          {pending ? <LoaderCircle size={19} className="animate-spin" /> : <ArrowRight size={19} />}
        </button>
      </form>
      <div className={styles.examples}>
        <span>Try</span>
        {suggestions.map(word => (
          <Link key={word} href={`/explore?q=${encodeURIComponent(word)}`}>{word}</Link>
        ))}
      </div>
    </div>
  )
}
