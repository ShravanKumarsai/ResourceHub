'use client'

import { RouteLink as Link } from '@/components/ui/route-link'
import { useState } from 'react'
import { ProgressButton } from '@/components/app/action-progress'
import { Input } from '@/components/ui/input'
import { createClient } from '@/lib/supabase/client'

export function ResetPasswordForm({ email }: { email?: string }) {
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  const [complete, setComplete] = useState(false)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    const password = form.get('password')
    if (typeof password !== 'string' || password.length < 8 || password !== form.get('confirm')) {
      setMessage('Enter the same password in both fields, using at least 8 characters.')
      return
    }
    setPending(true)
    setMessage('')
    try {
      const { error } = await createClient().auth.updateUser({ password })
      if (error) {
        setMessage(error.code === 'weak_password' || error.code === 'same_password'
          ? 'Choose a stronger password that differs from the current one.'
          : 'Could not change your password. Log in again or request a fresh reset link.')
        return
      }
      setComplete(true)
    } catch {
      setMessage('Could not reach the authentication service. Please try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="w-full">
      <h1 className="text-2xl font-semibold tracking-tight">{complete ? 'Password updated' : 'Set a new password'}</h1>
      {complete ? (
        <p role="status" className="mt-4 rounded-lg bg-status-approved-bg p-3 text-sm text-status-approved motion-safe:animate-in motion-safe:fade-in">Use your new password the next time you log in.</p>
      ) : (
        <form className="mt-5 space-y-4" onSubmit={submit}>
          <p className="break-words text-sm text-ink-muted">Signed in as {email}</p>
          <label className="block text-sm font-medium">
            New password
            <Input name="password" type="password" autoComplete="new-password" className="mt-1.5 h-11" required minLength={8} placeholder="At least 8 characters" />
          </label>
          <label className="block text-sm font-medium">
            Confirm new password
            <Input name="confirm" type="password" autoComplete="new-password" className="mt-1.5 h-11" required minLength={8} />
          </label>
          {message ? <p role="alert" className="text-sm text-status-rejected">{message}</p> : null}
          <ProgressButton type="submit" className="w-full" pending={pending} pendingLabel="Updating…">
            Update password
          </ProgressButton>
        </form>
      )}
      <Link href="/auth/status" className="mt-5 inline-flex min-h-11 items-center text-sm font-medium text-link hover:underline">View account and workspaces</Link>
    </div>
  )
}
