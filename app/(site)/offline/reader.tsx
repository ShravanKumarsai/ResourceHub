'use client'

import { useEffect, useRef } from 'react'
import { connectReader } from '@/public/offline-reference-v1.js'
import { Input } from '@/components/ui/input'
import { buttonVariants } from '@/components/ui/button'

export function Reader() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => connectReader(ref.current), [])
  return (
    <div className="surface-panel space-y-4 p-4" ref={ref}>
      <form className="space-y-3">
        <label>
          Offline passphrase
          <Input type="password" autoComplete="off" required minLength={12} maxLength={256} />
        </label>
        <button type="submit" className={buttonVariants()}>
          Unlock reference
        </button>
      </form>
      <p className="whitespace-pre-line wrap-anywhere" role="status" />
      <div className="flex flex-wrap gap-3">
        <button data-lock type="button" className={buttonVariants({ variant: 'outline' })}>
          Lock
        </button>
        <button data-remove type="button" className={buttonVariants({ variant: 'outline' })}>
          Remove saved copy
        </button>
      </div>
    </div>
  )
}
