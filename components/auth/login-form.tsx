'use client'

import { RouteLink as Link } from '@/components/ui/route-link'
import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Eye, EyeOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ProgressButton } from '@/components/app/action-progress'
import { Input } from '@/components/ui/input'
import { accessHref, type AccessIntent, authHref, saveIntent, type BookingIntent } from '@/lib/auth/intent'
import type { WorkspaceId } from '@/lib/auth/access'
import { createClient } from '@/lib/supabase/client'

export function LoginForm({
  nextPath,
  initialWorkspace,
  application,
  intent,
  verificationFailed,
  configured,
  google,
  microsoft,
}: {
  nextPath?: string
  application?: AccessIntent
  initialWorkspace?: WorkspaceId
  intent?: BookingIntent
  verificationFailed: boolean
  configured: boolean
  google: boolean
  microsoft: boolean
}) {
  const resource = intent?.resource
  // Keep browser autofill intact when a slow phone hydrates after typing.
  const emailInput = useRef<HTMLInputElement>(null)
  const [ready, setReady] = useState(false)
  useEffect(() => { setReady(true) }, [])
  const [visible, setVisible] = useState(false)
  const [recovering, setRecovering] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState(verificationFailed
    ? 'That link could not be verified. Open the latest link in the browser where you requested it.'
    : '')
  const [pending, setPending] = useState(false)

  function changeMode() {
    setVisible(false)
    setSent(false)
    setError('')
    setRecovering(!recovering)
  }

  async function signInWithProvider(provider: 'google' | 'azure' | 'sso') {
    if (pending || !configured) return
    setPending(true)
    setError('')
    try {
      const email = emailInput.current?.value.trim() ?? ''
      if (provider === 'sso' && (!email.includes('@') || !emailInput.current?.reportValidity())) {
        setError('Enter your university email address first.')
        setPending(false)
        emailInput.current?.focus()
        return
      }
      const domain = email.toLowerCase().split('@')[1]
      if (provider === 'sso') {
        const check = await createClient().rpc('campus_sso', { p_domain: domain, p_provider: null })
        if (check.error || check.data !== true) {
          setError('University sign-in is unavailable for this domain. Check your university email or contact your campus administrator.')
          setPending(false)
          return
        }
      }
      // Use the same exact PKCE callback URL as email signup.
      const redirectTo = new URL('/auth/callback', window.location.origin).href
      const { error, data } = provider === 'sso'
        ? await createClient().auth.signInWithSSO({
            domain,
            options: { redirectTo, skipBrowserRedirect: true },
          })
        : await createClient().auth.signInWithOAuth({
            provider,
            options: {
              redirectTo,
              scopes: provider === 'azure' ? 'email' : undefined,
              skipBrowserRedirect: true,
            },
          })
      if (error || !data?.url) throw error
      saveIntent(intent)
      document.cookie = `rh_oauth_next=${encodeURIComponent(nextPath ?? '')}; Path=/auth/callback; Max-Age=${nextPath ? 600 : 0}; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`
      document.cookie = `rh_oauth_access=${application ? encodeURIComponent(new URLSearchParams(application).toString()) : ''}; Path=/auth/callback; Max-Age=${application ? 600 : 0}; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`
      document.cookie = `rh_oauth_resource=${resource ?? ''}; Path=/auth/callback; Max-Age=${resource ? 600 : 0}; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`
      window.location.assign(data.url)
    } catch {
      setError('Could not start institutional sign-in. Try again or use your password.')
      setPending(false)
    }
  }

  function completeSignIn() {
    saveIntent(intent)
    const params = new URLSearchParams()
    if (initialWorkspace) params.set('workspace', initialWorkspace)
    if (resource) params.set('resource', resource)
    // Discard prefetched data from the previous session before entering a workspace.
    window.location.replace(nextPath ?? (application ? accessHref('/access', application) : params.size ? `/auth/workspace?${params}` : '/auth/workspace'))
  }

  async function signInWithPasskey() {
    if (pending || !configured || process.env.NEXT_PUBLIC_RESOURCEHUB_PASSKEYS !== 'true') return
    setPending(true)
    setError('')
    try {
      const { data, error } = await createClient().auth.signInWithPasskey()
      if (error || !data?.session) throw error
      completeSignIn()
    } catch {
      setError('Passkey sign-in was cancelled or unavailable. Try again or use another sign-in method.')
    } finally {
      setPending(false)
    }
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || !configured) return
    setError('')
    setPending(true)

    try {
      const values = new FormData(event.currentTarget)
      const email = String(values.get('email') ?? '')
      const password = String(values.get('password') ?? '')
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

      completeSignIn()
    } catch {
      setError('Could not reach the authentication service. Please try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="w-full">
      <h1 key={recovering ? 'recovery' : 'login'} className="text-[30px] leading-tight font-semibold motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-200 sm:text-[36px]">
        {recovering ? 'Reset your password' : 'Log in to ResourceHub'}
      </h1>
      {application && !recovering && <p className="mt-2 text-sm text-ink-muted">Sign in to continue your application. New here? <Link className="font-medium text-link underline" href={accessHref('/register', application)}>Create an account</Link></p>}
      {recovering && !sent ? (
        <p className="mt-2 text-sm leading-6 text-ink-muted">
          Enter your account email to request a password reset link.
        </p>
      ) : null}
      {sent ? (
        <p role="status" className="mt-6 rounded-xl bg-status-approved-bg p-4 text-sm leading-6 text-status-approved motion-safe:animate-in motion-safe:fade-in">
          If an account matches this email, you’ll receive a reset link. Open it in this browser.
        </p>
      ) : (
        <form method="post" onSubmit={onSubmit} className="mt-6 space-y-5">
          {process.env.NEXT_PUBLIC_RESOURCEHUB_PASSKEYS === 'true' && !recovering && ready &&
            window.isSecureContext && !!window.PublicKeyCredential && (
              <Button type="button" variant="outline" className="w-full" size="lg"
                disabled={pending || !configured} onClick={() => void signInWithPasskey()}>
                Sign in with a passkey
              </Button>
            )}
          {!recovering && (google || microsoft) && (
            <div className="grid gap-2">
              {google && (
                <Button type="button" size="lg" variant="outline" disabled={!configured || pending} onClick={() => void signInWithProvider('google')}>
                  Continue with Google
                </Button>
              )}
              {microsoft && (
                <Button type="button" size="lg" variant="outline" disabled={!configured || pending} onClick={() => void signInWithProvider('azure')}>
                  Continue with Microsoft
                </Button>
              )}
              <span className="mt-2 text-center text-xs text-ink-muted">or sign in with email</span>
            </div>
          )}
          <div>
            <label htmlFor="login-email" className="mb-1.5 block text-sm font-medium">Email address</label>
            <Input
              id="login-email"
              name="email"
              type="email"
              autoComplete="username"
              maxLength={254}
              required
              className="h-11"
              ref={emailInput}
            />
          </div>
          {!recovering ? (
            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-2">
                <label htmlFor="login-password" className="text-sm font-medium">Password</label>
                <button type="button" className="min-h-11 text-[13px] font-medium text-link underline-offset-4 hover:underline" onClick={changeMode} disabled={pending}>
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <Input
                  id="login-password"
                  name="password"
                  type={visible ? 'text' : 'password'}
                  autoComplete="current-password"
                  className="h-11 pr-11"
                  required
                />
                <button
                  type="button"
                  className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-lg text-ink-muted hover:text-link motion-safe:transition-colors"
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
          {process.env.NEXT_PUBLIC_CAMPUS_SSO === 'true' && !recovering && (
            <Button type="button" variant="outline" className="w-full" disabled={!ready || pending || !configured}
              onClick={() => signInWithProvider('sso')}>Use university SSO</Button>
          )}
          <ProgressButton
            type="submit" size="lg" className="w-full" pending={pending} disabled={!ready || !configured}
            pendingLabel={recovering ? 'Sending link…' : 'Signing in…'}
          >
            {recovering ? 'Send reset link' : 'Log in'} <ArrowRight aria-hidden />
          </ProgressButton>
        </form>
      )}
      <p className="mt-5 border-t border-line-muted pt-3 text-center text-sm text-ink-muted">
        {recovering ? (
          <button type="button" className="inline-flex min-h-11 items-center font-semibold text-link underline-offset-4 hover:underline" onClick={changeMode} disabled={pending}>
            Back to login
          </button>
        ) : (
          <>New to ResourceHub? <Link href={application ? accessHref('/register', application) : authHref('/register', intent)} className="inline-flex min-h-11 items-center font-semibold text-link underline-offset-4 hover:underline">Create an account</Link></>
        )}
      </p>
    </div>
  )
}
