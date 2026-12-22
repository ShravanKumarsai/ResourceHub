'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ArrowRight, Eye, EyeOff } from 'lucide-react'
import { RolePicker } from '@/components/auth/role-picker'
import { ProgressButton } from '@/components/app/action-progress'
import { Input } from '@/components/ui/input'
import type { WorkspaceId } from '@/lib/auth/access'
import { createClient } from '@/lib/supabase/client'

export function LoginForm({
  initialWorkspace,
  resource,
  verificationFailed,
  configured,
}: {
  initialWorkspace: WorkspaceId
  resource?: string
  verificationFailed: boolean
  configured: boolean
}) {
  const [workspace, setWorkspace] = useState(initialWorkspace)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)
  const [recovering, setRecovering] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState(verificationFailed
    ? 'That link could not be verified. Open the latest link in the browser where you requested it.'
    : '')
  const [pending, setPending] = useState(false)

  function changeMode() {
    setPassword('')
    setVisible(false)
    setSent(false)
    setError('')
    setRecovering(!recovering)
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || !configured) return
    setError('')
    setPending(true)

    try {
      const supabase = createClient()
      if (recovering) {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: new URL('/auth/callback', window.location.origin).href,
        })
        if (error?.status === 429) {
          setError('Too many requests. Wait a few minutes before trying again.')
        } else if (error && error.code !== 'user_not_found') {
          setError('We could not request a reset link. Please try again.')
        } else {
          setSent(true)
        }
        return
      }

      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })
      if (error) {
        setError(error.status === 429
          ? 'Too many requests. Wait a few minutes before trying again.'
          : error.code === 'email_not_confirmed'
            ? 'Open the confirmation link in your email before logging in.'
            : error.code === 'invalid_credentials'
              ? 'The email or password is incorrect. Please try again.'
              : 'Sign-in is temporarily unavailable. Please try again.')
        return
      }

      const params = new URLSearchParams({ workspace })
      if (resource && workspace === 'student') params.set('resource', resource)
      // Discard prefetched data from the previous session before entering a workspace.
      window.location.replace(`/auth/workspace?${params}`)
    } catch {
      setError('Could not reach the authentication service. Please try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="w-full max-w-md rounded-3xl border border-line bg-card p-6 shadow-sm sm:p-8">
      <h1 className="text-3xl font-semibold tracking-tight">
        {recovering ? 'Reset your password' : 'Log in to ResourceHub'}
      </h1>
      {recovering && !sent ? (
        <p className="mt-2 text-sm leading-6 text-ink-muted">
          Enter your account email to request a password reset link.
        </p>
      ) : null}
      {sent ? (
        <p role="status" className="mt-6 rounded-xl bg-teal-soft p-4 text-sm leading-6">
          If an account matches this email, you’ll receive a reset link. Open it in this browser.
        </p>
      ) : (
        <form onSubmit={onSubmit} className="mt-6 space-y-5">
          {!recovering ? (
            <RolePicker value={workspace} onChange={setWorkspace} disabled={pending} />
          ) : null}
          <div>
            <label htmlFor="login-email" className="mb-1.5 block text-sm font-medium">Email address</label>
            <Input
              id="login-email"
              type="email"
              autoComplete="username"
              maxLength={254}
              required
              className="h-11"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          {!recovering ? (
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="login-password" className="text-sm font-medium">Password</label>
                <button type="button" className="text-teal text-[13px] hover:underline" onClick={changeMode} disabled={pending}>
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <Input
                  id="login-password"
                  type={visible ? 'text' : 'password'}
                  autoComplete="current-password"
                  className="h-11 pr-11"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                <button
                  type="button"
                  className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-lg text-ink-muted hover:text-ink"
                  onClick={() => setVisible(!visible)}
                  aria-label={visible ? 'Hide password' : 'Show password'}
                >
                  {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>
          ) : null}
          {error || !configured ? (
            <p role="alert" className="text-status-rejected bg-status-rejected-bg rounded-lg px-3 py-2 text-[13px]">
              {error || 'Sign-in is unavailable until the site administrator connects Supabase.'}
            </p>
          ) : null}
          <ProgressButton
            type="submit" size="lg" className="w-full" pending={pending} disabled={!configured}
            pendingLabel={recovering ? 'Sending link…' : 'Signing in…'}
          >
            {recovering ? 'Send reset link' : 'Log in'} <ArrowRight aria-hidden />
          </ProgressButton>
        </form>
      )}
      <p className="text-ink-muted mt-6 text-center text-sm">
        {recovering ? (
          <button type="button" className="text-teal font-medium hover:underline" onClick={changeMode} disabled={pending}>
            Back to login
          </button>
        ) : (
          <>New to ResourceHub? <Link href="/register" className="text-teal font-medium hover:underline">Create an account</Link></>
        )}
      </p>
    </div>
  )
}
