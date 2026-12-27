'use client'

import { useState } from 'react'
import { ProgressButton } from '@/components/app/action-progress'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { createClient } from '@/lib/supabase/client'

export function AuthenticatorCode({ factors, destination }: { factors: string[]; destination?: string }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    setPending(true)
    setError('')
    try {
      const { error } = await createClient().auth.mfa.challengeAndVerify({
        factorId: String(form.get('factor') || factors[0]),
        code: String(form.get('code')).trim(),
      })
      if (error) {
        setError(error.status === 429 ? 'Wait a moment before trying again.' : 'Use the latest code from your authenticator and try again.')
        return
      }
      if (destination) window.location.replace(destination)
      else window.location.reload()
    } catch {
      setError('Unable to verify the code. Check your connection and try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1 motion-safe:duration-150">
      {factors.length > 1 && (
        <label className="text-sm font-medium">
          Authenticator
          <NativeSelect name="factor" className="mt-2">
            {factors.map((factor, i) => <option key={factor} value={factor}>Device {i + 1}</option>)}
          </NativeSelect>
        </label>
      )}
      <label className="text-sm font-medium">
        Verification code
        <Input
          className="mt-2 h-12 text-center font-mono text-base tracking-[.35em]" name="code" inputMode="numeric"
          autoComplete="one-time-code" required maxLength={6} pattern="[0-9]{6}" placeholder="000000"
          aria-invalid={!!error} aria-describedby={error ? 'code-error' : undefined}
        />
      </label>
      {error && <p id="code-error" role="alert" className="text-sm text-status-rejected">{error}</p>}
      <ProgressButton size="lg" pending={pending} pendingLabel="Verifying…" type="submit">Verify code</ProgressButton>
    </form>
  )
}
