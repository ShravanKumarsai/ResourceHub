'use client'

import { useRouter } from 'next/navigation'
import type { ReactNode } from 'react'
import { useRef, useState, useTransition } from 'react'
import { Search, X, ArrowRight, LoaderCircle } from 'lucide-react'
import styles from './landing.module.css'

export function HeroSearch({ categoryInput, suggestions }: {categoryInput: ReactNode; suggestions: ReactNode}) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [pending, startTransition] = useTransition()
  const input = useRef<HTMLInputElement>(null)

  function clear() {
    setQuery('')
    input.current?.focus()
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const params = new URLSearchParams()
    if (query.trim()) params.set('q', query.trim())
    const category = new FormData(event.currentTarget).get('category')
    if (typeof category === 'string' && category) params.set('category', category)
    startTransition(() => router.push(params.size ? `/explore?${params}` : '/explore'))
  }

  return (
    <div className="mt-6 sm:mt-7">
      <form action="/explore" role="search" aria-label="Find resources" className={styles.search} onSubmit={submit}>
        <label className="flex min-w-0 flex-1 items-center gap-3">
          <Search className="size-5 shrink-0 text-ink-muted" aria-hidden />
          <input
            ref={input}
            aria-label="Search equipment and spaces"
            autoComplete="off"
            placeholder="Search equipment, labs, or spaces"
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
          <button type="button" onClick={clear} aria-label="Clear search" className="grid size-8 shrink-0 place-items-center rounded-full hover:bg-surface">
            <X size={16} />
          </button>
        )}
        {categoryInput}
        <button className={styles.submit} type="submit" disabled={pending} aria-busy={pending} aria-label="Search">
          <span className="hidden min-[430px]:inline">Search</span>
          {pending ? <LoaderCircle size={19} className="animate-spin" /> : <ArrowRight size={19} />}
        </button>
      </form>
      {suggestions}
    </div>
  )
}
