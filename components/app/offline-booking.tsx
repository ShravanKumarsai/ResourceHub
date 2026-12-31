'use client'

import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { removeReference, unlockReference } from '@/public/offline-reference-v1.js'

export function OfflineBooking() {
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const secret = useRef<HTMLInputElement>(null)
  const version = useRef(0)
  function lock() {
    if (secret.current) secret.current.value = ''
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
    <label>Offline passphrase<input type="password" autoComplete="off" ref={secret} maxLength={256} minLength={12} required className="mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-input px-3" /></label>
    <Button disabled={busy} type="submit">Unlock reference</Button>
    <div className="flex flex-wrap gap-2">
        <Button type="reset" variant="outline" onClick={lock}>Lock</Button>
        <Button type="reset" variant="outline" onClick={() => { lock(); try { removeReference(); setMessage('Removed from this browser.') } catch { setMessage('Storage unavailable.') } }}>Remove copy</Button>
    </div>
    <p role="status" className="wrap-anywhere">{message}</p>
  </form>
}
