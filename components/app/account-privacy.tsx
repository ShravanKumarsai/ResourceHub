'use client'

import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'

const HISTORY = 'resourcehub:public-visits:v1'
const DISABLED = 'resourcehub:hide-history'

export function AccountPrivacy() {
  const [paused, setPaused] = useState<boolean | null>(null)
  const [message, setMessage] = useState('')

  useEffect(() => {
    try {
      setPaused(Boolean(sessionStorage.getItem(DISABLED)))
    } catch {
      setMessage('This browser does not allow access to tab history.')
    }
  }, [])

  function toggleHistory() {
    try {
      if (paused) sessionStorage.removeItem(DISABLED)
      else {
        sessionStorage.removeItem(HISTORY)
        sessionStorage.setItem(DISABLED, '1')
      }
      setMessage(paused ? 'Recently viewed listings are enabled.' : 'History cleared and paused for this tab.')
      setPaused(!paused)
    } catch {
      setMessage('Could not change this tab’s history settings.')
    }
  }

  return (
    <section className="surface-panel mt-6 space-y-4 p-5 text-sm leading-6" aria-labelledby="account-privacy">
      <h2 className="text-base font-semibold" id="account-privacy">Privacy and data</h2>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-ink-muted">
          Download your profile, memberships, personal bookings, notifications, delivery preferences and saved resources.
          Keep this file private, especially on a shared computer.
        </p>
        <a className={buttonVariants({ variant: 'outline', className: 'min-h-11' })} href="/api/account/export">
          <Download aria-hidden="true" /> Download my data (JSON)
        </a>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="max-w-xl text-ink-muted">
          Recent suggestions use up to four public listings viewed in this tab. Clearing history leaves saved resources intact.
        </p>
        <Button type="button" variant="outline" className="min-h-11" disabled={paused === null} onClick={toggleHistory}>
          {paused ? 'Resume history for this tab' : 'Clear and pause tab history'}
        </Button>
        <span className={message ? 'w-full text-ink-muted' : 'sr-only'} role="status">{message}</span>
      </div>
      <p className="border-t border-line pt-4 text-ink-muted">
        To request account deletion, contact your institution’s ResourceHub administrator from your registered email.
        Ask which records they can remove and how they handle any open bookings or equipment returns.
      </p>
    </section>
  )
}
