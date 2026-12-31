'use client'

import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { removeReference, unlockReference } from '@/public/offline-reference-v1.js'

export function OfflineBooking() {
  const [message, setMessage] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const secret = useRef<HTMLInputElement>(null)
  const version = useRef(0)
  function lock() {
    if (secret.current) secret.current.value = ''
    setConfirm(false)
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
    setConfirm(false)
    const passphrase = secret.current?.value || ''
    e.currentTarget.reset()
    const current = ++version.current
    setBusy(true)
    try {
      const result = await unlockReference(passphrase)
      if (version.current === current) setMessage(result)
    } catch {
      if (version.current === current) setMessage('Check the passphrase or save a booking first.')
    } finally { setBusy(false) }
  }}>
    <label className="font-medium">Offline passphrase<input type="password" autoComplete="off" ref={secret} maxLength={256} minLength={12} required className="mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-input px-3" /></label>
    <Button disabled={busy} type="submit">{busy ? 'Unlocking…' : 'Unlock reference'}</Button>
    <p role="status" className="rounded-lg bg-canvas p-3 whitespace-pre-line wrap-anywhere empty:hidden">{message}</p>
    {confirm ? <div className="space-y-3 rounded-lg bg-status-rejected-bg p-3">
      <p>Remove the encrypted copy from this browser? Your booking will stay active.</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => setConfirm(false)}>Keep copy</Button>
        <Button type="button" variant="destructive" onClick={() => {
          lock()
          try { removeReference(); setMessage('Removed from this browser.') }
          catch { setMessage('Storage unavailable.') }
        }}>Confirm removal</Button>
      </div>
    </div> : <div className="flex flex-wrap justify-between gap-2">
      <Button type="reset" variant="outline" onClick={lock}>Lock</Button>
      <Button type="button" variant="ghost" className="text-status-rejected" onClick={() => { lock(); setConfirm(true) }}>Remove copy</Button>
    </div>}
  </form>
}
