'use client'

import { useEffect, useRef, useState } from 'react'
import type { Booking } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { removeReference, saveReference, unlockReference } from '@/public/offline-reference-v1.js'

export function OfflineBooking({ booking, name }: { booking?: Booking; name?: string }) {
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const version = useRef(0)
  function lock() {
    version.current++
    setMessage('')
  }
  useEffect(() => {
    const hide = () => { if (document.hidden) lock() }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', lock)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', lock)
    }
  }, [])
  return <form className="grid gap-3 py-3 text-sm" onSubmit={async e => {
    e.preventDefault()
    const passphrase = String(new FormData(e.currentTarget).get('secret'))
    e.currentTarget.reset()
    const current = ++version.current
    setBusy(true)
    try {
      if (booking) await saveReference(passphrase, booking, name)
      const result = booking ? 'Saved to this browser.' : await unlockReference(passphrase)
      if (version.current === current) setMessage(result)
    } catch {
      if (version.current === current) setMessage(booking ? 'Could not save. Check browser storage.' : 'Check the passphrase or save a booking first.')
    } finally { setBusy(false) }
  }}>
    {booking && <p>Replace your previous saved copy. Choose a separate passphrase of at least 12 characters.</p>}
    <label>Offline passphrase<input type="password" autoComplete="off" name="secret" minLength={12} required className="mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-input px-3" /></label>
    <Button disabled={busy} type="submit">{booking ? 'Save encrypted copy' : 'Unlock reference'}</Button>
    {booking ? <a className="text-link underline" href="/offline">Open offline reader</a> :
      <div className="flex flex-wrap gap-2">
        <Button type="reset" variant="outline" onClick={lock}>Lock</Button>
        <Button type="reset" variant="outline" onClick={() => { lock(); try { removeReference(); setMessage('Removed from this browser.') } catch { setMessage('Storage unavailable.') } }}>Remove copy</Button>
      </div>}
    <p role="status" className="wrap-anywhere">{message}</p>
  </form>
}
