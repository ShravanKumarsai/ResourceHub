'use client'

import { useEffect, useState } from 'react'
import { KeyRound } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { ConfirmAction } from '@/components/app/confirm-action'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatDateTime } from '@/lib/format'

type Passkey = { id: string; created_at: string; friendly_name?: string; last_used_at?: string }

export function Passkeys() {
  if (process.env.NEXT_PUBLIC_RESOURCEHUB_PASSKEYS !== 'true') return null
  return <PasskeyManager />
}

function PasskeyManager() {
  const [keys, setKeys] = useState<Passkey[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [refresh, setRefresh] = useState(0)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  useEffect(() => {
    let active = true
    async function list() {
      setLoading(true)
      try {
        const { data, error } = await createClient().auth.passkey.list()
        if (error || !data) throw error
        if (active) setKeys(data)
      } catch {
        if (active) {
          setKeys(null)
          setError('Could not load your passkeys. Check your session and try again.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    void list()
    return () => { active = false }
  }, [refresh])

  async function update(passkeyId?: string, friendlyName?: string) {
    if (pending || loading) return
    setPending(true)
    setError('')
    setStatus('')
    try {
      const { auth } = createClient()
      if (!passkeyId) {
        const { data, error } = await auth.registerPasskey()
        if (error || !data) throw error
        setStatus('Passkey added. Give it a name to recognize it later.')
      } else if (friendlyName) {
        const { error } = await auth.passkey.update({ passkeyId, friendlyName })
        if (error) throw error
        setStatus('Passkey renamed.')
      } else {
        const { error } = await auth.passkey.delete({ passkeyId })
        if (error) throw error
        setStatus('Passkey removed from ResourceHub.')
      }
      setLoading(true)
      setRefresh(n => n + 1)
    } catch {
      setError('The passkey change was cancelled or unavailable. Try signing in again before retrying.')
    } finally {
      setPending(false)
    }
  }

  const busy = pending || loading
  return (
    <section className="surface-panel space-y-4 p-5 text-sm" aria-labelledby="passkey-heading">
      <h2 id="passkey-heading" className="flex items-center gap-2 text-base font-semibold">
        <KeyRound aria-hidden className="size-5 text-link" />Passkeys
      </h2>
      <p>Sign in with a device screen lock or security key. Your campus may still require an authenticator code.</p>
      {loading && <p role="status">Checking passkeys…</p>}
      {error && <p className="text-status-rejected" role="alert">{error}</p>}
      {status && <p role="status">{status}</p>}
      {!loading && keys === null && <Button type="button" variant="outline" onClick={() => {
        setError('')
        setRefresh(n => n + 1)
      }}>Retry</Button>}
      {keys !== null && <>
        {keys.length === 0 && <p>You have no registered passkeys.</p>}
        <ul className="divide-y divide-line">
          {keys.map((key, index) => {
            const name = key.friendly_name || 'Passkey ' + (index + 1)
            return <li key={key.id} className="space-y-2 py-3 wrap-anywhere">
              <p className="font-semibold">{name}</p>
              <p className="text-ink-muted">Added {formatDateTime(key.created_at)}
                {key.last_used_at && ' · Last used ' + formatDateTime(key.last_used_at)}</p>
              <div className="flex flex-wrap items-end gap-3">
                <form className="flex min-w-0 flex-wrap items-end gap-2" onSubmit={event => {
                  event.preventDefault()
                  const value = String(new FormData(event.currentTarget).get('friendly_name') ?? '').trim()
                  if (!value) return setError('Enter a name for this passkey.')
                  void update(key.id, value)
                }}>
                  <label className="min-w-0">Passkey name
                    <Input key={name} name="friendly_name" defaultValue={name} maxLength={120} required disabled={busy} />
                  </label>
                  <Button variant="outline" type="submit" disabled={busy}>Rename</Button>
                </form>
                <ConfirmAction title={'Remove ' + name + '?'} action="remove" destructive disabled={busy}
                  description="Make sure you can still sign in another way. This passkey will stop working for your ResourceHub account."
                  onConfirm={() => void update(key.id)}>Remove</ConfirmAction>
              </div>
            </li>
          })}
        </ul>
        {window.isSecureContext && !!window.PublicKeyCredential ?
          <Button type="button" disabled={busy} onClick={() => void update()}>Add passkey</Button>
          : <p>Use a browser with passkey support on HTTPS to register a device.</p>}
      </>}
    </section>
  )
}
