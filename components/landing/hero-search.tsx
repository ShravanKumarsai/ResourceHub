'use client'

import { useRouter } from 'next/navigation'
import type { ReactNode } from 'react'
import { useRef, useTransition } from 'react'
import { Search, X, ArrowRight, LoaderCircle } from 'lucide-react'
import { SessionPicker } from './session-picker'
import styles from './landing.module.css'

export function HeroSearch({ categoryInput, suggestions }: {categoryInput: ReactNode; suggestions: ReactNode}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const input = useRef<HTMLInputElement>(null)

  function clear() {
    if (!input.current) return
    input.current.value = ''
    input.current.focus({ preventScroll: true })
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    // The browser owns the text while typing. Don't render the picker on every keystroke.
    const params = new URLSearchParams()
    const data = new FormData(event.currentTarget)
    const query = data.get('q')?.toString().trim()
    if (query) params.set('q', query)
    for (const key of ['category', 'date', 'minutes']) {
      const value = data.get(key)
      if (typeof value === 'string' && value) params.set(key, value)
    }
    startTransition(() => router.push(params.size ? `/explore?${params}` : '/explore'))
  }

  return (
    <div className="mt-6 sm:mt-7">
      <form action="/explore" role="search" aria-label="Find resources" className={styles.search} onSubmit={submit}>
        <div className={styles.searchRow}>
          <label className="flex min-w-0 flex-1 items-center gap-3">
            <Search className="size-5 shrink-0 text-ink-muted" aria-hidden />
            <input
              ref={input}
              aria-label="Search equipment and spaces"
              autoComplete="off"
              placeholder="Find a room or tool"
              name="q"
              enterKeyHint="search"
              maxLength={120}
              onKeyDown={e => {
                if (e.key === 'Escape' && !e.nativeEvent.isComposing) clear()
              }}
              className="h-11 w-full min-w-0 outline-none placeholder:text-ink-muted focus-visible:outline-none sm:text-[15px]"
            />
          </label>
          <button type="button" onClick={clear} aria-label="Clear search"
            className={`${styles.clear} grid size-11 shrink-0 place-items-center rounded-full hover:bg-surface motion-safe:animate-in motion-safe:zoom-in-75 duration-150`}>
            <X size={16} aria-hidden />
          </button>
          <button className={styles.submit} type="submit" disabled={pending} aria-busy={pending} aria-label="Search">
            <span className="hidden min-[430px]:inline">Search</span>
            {pending ? <LoaderCircle size={19} className="motion-safe:animate-spin" /> : <ArrowRight size={19} />}
          </button>
        </div>
        <div className={styles.controls}>
          <SessionPicker />
          {categoryInput}
        </div>
      </form>
      {suggestions}
    </div>
  )
}
