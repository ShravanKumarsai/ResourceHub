'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { ConfirmAction } from '@/components/app/confirm-action'
import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/lib/format'

export function Passkeys() {
  const [keys, setKeys] = useState<{ id: string; friendly_name?: string; created_at: string }[]>([])
  const [status, setStatus] = useState('')
  const [pending, setPending] = useState(true)
  async function update(action: 'list' | 'add' | 'remove', id?: string) {
    setPending(true)
    setStatus('')
    try {
      const { auth } = createClient()
      if (!window.PublicKeyCredential || !window.isSecureContext)
        return setStatus('Passkeys require a compatible browser and secure connection.')
      if (action === 'add' && (await auth.registerPasskey()).error) throw Error()
      if (action === 'remove' && id && (await auth.passkey.delete({ passkeyId: id })).error) throw Error()
      const { data, error } = await auth.passkey.list()
      if (error) throw error
      setKeys(data)
      setStatus(data.length ? data.length + ' registered' : 'No passkeys registered.')
    } catch {
      setStatus('Could not complete the passkey request. Check device support and sign in again.')
    } finally {
      setPending(false)
    }
  }
  useEffect(() => {
    void update('list')
  }, [])
  return (
    <div className="space-y-3 text-sm">
      {keys.map((k) => (
        <div className="flex flex-wrap items-center justify-between gap-2" key={k.id}>
          {k.friendly_name || 'Passkey'} · {formatDateTime(k.created_at)}
          <ConfirmAction
            destructive
            title="Remove passkey?"
            description="Keep another sign-in method available."
            action="remove"
            disabled={pending}
            onConfirm={() => void update('remove', k.id)}
          >
            Remove
          </ConfirmAction>
        </div>
      ))}
      <Button disabled={pending} onClick={() => void update('add')}>
        Add passkey
      </Button>
      <p role="status">{pending ? 'Contacting authenticator…' : status}</p>
    </div>
  )
}
