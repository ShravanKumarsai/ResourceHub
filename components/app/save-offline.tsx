'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import type { Booking } from '@/lib/types'

export function OfflineBooking({
  booking,
  resource,
  close,
}: {
  booking: Booking
  resource: string
  close: () => void
}) {
  const [pending, setPending] = useState(false)
  const [saved, setSaved] = useState(false)
  const [feedback, setFeedback] = useState('')

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const field = event.currentTarget.elements.namedItem('phrase') as HTMLInputElement
    const phrase = field.value
    field.value = ''
    if (phrase.trim().length < 12) return setFeedback('Use at least 12 characters, excluding surrounding spaces.')
    setPending(true)
    setFeedback('')
    try {
      const { saveReference } = await import('@/public/offline-reference-v1.js')
      await saveReference(phrase, booking, resource)
      setSaved(true)
      const ready =
        navigator.serviceWorker?.controller &&
        (await window.caches?.match('/offline-reference-v1.js', { cacheName: 'rh-reader-v1' }))
      setFeedback(
        ready
          ? 'Encrypted copy saved. Open it here, even offline.'
          : 'Encrypted copy saved. The offline reader is not ready. Keep a connection to unlock it.',
      )
    } catch {
      setFeedback('Could not save or verify the copy. Check secure browsing and local storage permissions.')
    } finally {
      setPending(false)
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) close()
      }}
    >
      <DialogContent showCloseButton={!pending}>
        <DialogTitle>Save offline reference</DialogTitle>
        <DialogDescription>
          {resource} · {booking.date} · {booking.start}–{booking.end} IST. This replaces any saved reference in
          this browser. The encrypted copy stays here after sign-out. It cannot authorize collection or return.
        </DialogDescription>
        {saved ? (
          <a href="/offline" className="inline-flex min-h-11 items-center font-semibold text-link underline">
            Open offline reader
          </a>
        ) : (
          <form onSubmit={save} method="post" className="space-y-4">
            <label className="grid gap-2">
              New offline passphrase
              <Input
                name="phrase" maxLength={256}
                required
                type="password"
                minLength={12}
                maxLength={256}
                autoComplete="new-password"
                disabled={pending}
              />
              <span className="text-xs text-ink-muted">
                At least 12 characters. Choose a unique phrase you can remember. It cannot be recovered.
              </span>
            </label>
            <Button type="submit" disabled={pending}>
              {pending ? 'Encrypting…' : 'Encrypt and save'}
            </Button>
          </form>
        )}
        <p role="status">{feedback}</p>
      </DialogContent>
    </Dialog>
  )
}
