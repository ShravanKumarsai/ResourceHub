'use client'

import { useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { AuthenticatorCode } from '@/components/auth/authenticator-code'
import { ConfirmAction } from '@/components/app/confirm-action'
import { RemoteLogoutButton } from '@/components/auth/logout-actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { createClient } from '@/lib/supabase/client'

type Enrollment = { id: string; totp: { qr_code: string; secret: string } }

export function AccountSecurity({ canEnroll, factors, destination, hideRemoteLogout }: { hideRemoteLogout?: boolean; canEnroll: boolean; factors: string[]; destination?: string }) {
  const [setup, setSetup] = useState<Enrollment | null>(null)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function updateFactor(remove?: string) {
    if (pending) return
    setPending(true)
    setError('')
    try {
      const { mfa } = createClient().auth
      if (remove) {
        const { error } = await mfa.unenroll({ factorId: remove })
        if (error) throw error
        setSetup(null)
        if (factors.includes(remove)) window.location.reload()
      } else {
        const { data, error } = await mfa.enroll({ factorType: 'totp', issuer: 'ResourceHub' })
        if (error) throw error
        setSetup(data)
      }
    } catch {
      setError('Could not update the authenticator. Try again or contact your institution.')
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="surface-panel mt-6 space-y-5 p-5" aria-labelledby="account-security">
      <h2 className="flex scroll-mt-24 items-center gap-2 font-semibold" id="account-security">
        <ShieldCheck className="size-5 text-link" aria-hidden /> Account security
      </h2>
      {(canEnroll || factors.length > 0) && (
        <div className="max-w-md space-y-3 border-b border-line pb-5">
          <h3 className="text-sm font-semibold">Two-step workspace sign-in</h3>
          {factors.length > 0 ? factors.map((factor, i) => (
            <div key={factor} className="flex flex-wrap items-center gap-3">
              <span className="text-sm">Authenticator {i + 1} connected</span>
              <ConfirmAction
                title="Disconnect authenticator?"
                description="This device will no longer verify your sign-ins. If your campus requires two steps, you must set up another authenticator before opening your staff workspace."
                disabled={pending} action="disconnect" onConfirm={() => void updateFactor(factor)}
              >Disconnect</ConfirmAction>
            </div>
          )) : setup ? (
            <>
              <p className="text-sm text-ink-muted">Scan this code in your authenticator app. Keep your authenticator and setup key private.</p>
              {setup.totp.qr_code.startsWith('data:image/svg+xml') && (
                <img src={setup.totp.qr_code} alt="Authenticator setup QR code" width="200" height="200" />
              )}
              <details className="text-sm">
                <summary className="cursor-pointer py-3 font-medium text-link">Use the setup key instead</summary>
                <Input autoComplete="off" readOnly value={setup.totp.secret} aria-label="Authenticator setup key" onFocus={e => e.target.select()} />
              </details>
              <AuthenticatorCode factors={[setup.id]} destination={destination} />
              <Button variant="ghost" disabled={pending} onClick={() => void updateFactor(setup.id)}>Cancel setup</Button>
            </>
          ) : (
            <>
              <p className="text-sm text-ink-muted">Use an authenticator code when you open your workspace. Losing access to the app could require help from your institution.</p>
              <Button className="max-w-full whitespace-normal" disabled={pending} onClick={() => void updateFactor()}>Set up authenticator</Button>
            </>
          )}
          {error && <p className="text-sm text-status-rejected" role="alert">{error}</p>}
        </div>
      )}
      {!hideRemoteLogout && <RemoteLogoutButton />}
    </section>
  )
}
