'use client'

import { RouteLink as Link } from '@/components/ui/route-link'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { ProgressButton } from '@/components/app/action-progress'
import { authHref, saveIntent, type BookingIntent } from '@/lib/auth/intent'
import { campusName } from '@/lib/auth/campus'
import { completeRegistration } from '@/lib/auth/registration'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { createClient } from '@/lib/supabase/client'
import { logSupabaseError } from '@/lib/supabase/dev-error'

interface InstitutionOption {
  id: string
  name: string
}

export function RegisterForm({ intent }: { intent?: BookingIntent }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [institutionId, setInstitutionId] = useState('')
  const [requestedRole, setRequestedRole] = useState<'student' | 'resource_owner'>('student')
  const [institutions, setInstitutions] = useState<InstitutionOption[]>([])
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [success, setSuccess] = useState('')
  const [reload, setReload] = useState(0)
  const [isLoadingInstitutions, setIsLoadingInstitutions] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    let active = true

    async function loadInstitutions() {
      try {
        const supabase = createClient()
        const { data, error } = await supabase
          .from('institutions')
          .select('id, name')
          .eq('is_active', true)
          .order('name')

        if (error) throw error
        if (active) {
          const options = (data ?? []) as InstitutionOption[]
          setInstitutions(options)
          if (intent?.campus && options.some(item => item.id === intent.campus)) setInstitutionId(intent.campus)
          else if (options.length === 1) setInstitutionId(options[0].id)
        }
      } catch {
        if (active) setFormError('Active institutions could not be loaded. Please try again later.')
      } finally {
        if (active) setIsLoadingInstitutions(false)
      }
    }

    void loadInstitutions()
    return () => {
      active = false
    }
  }, [reload, intent?.campus])

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setFormError('')
    setSuccess('')
    const next: Record<string, string> = {}
    if (name.trim().length < 2 || name.length > 120) next.name = 'Use 2 to 120 characters for your name.'
    const emailField = e.currentTarget.elements.namedItem('email') as HTMLInputElement
    if (!emailField.validity.valid || email.length > 254) next.email = 'Enter a valid institutional email address.'
    if (password.length < 8) next.password = 'Use at least 8 characters.'
    if (!institutionId) next.institution = 'Choose an active institution.'
    setErrors(next)
    const firstError = Object.keys(next)[0]
    if (firstError) {
      document.getElementById('reg-' + firstError)?.focus()
      return
    }

    setIsSubmitting(true)
    try {
      const supabase = createClient()
      saveIntent(intent)
      const redirectTo = new URL('/auth/callback', window.location.origin)
      const cleanedName = name.trim()
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: redirectTo.toString(),
          data: {
            institution_id: institutionId,
            requested_role: requestedRole,
            signup_intent: intent,
            display_name: cleanedName,
            full_name: cleanedName,
            name: cleanedName,
          },
        },
      })

      if (error) {
        logSupabaseError('Account registration failed', error)
        setFormError(error.status === 429
          ? 'Too many requests. Wait a few minutes and try again.'
          : error.code === 'weak_password'
            ? 'Choose a longer, less predictable password.'
            : 'Could not create your account. Check your details or try logging in.')
        return
      }

      if (data.session && data.user) {
        const destination = await completeRegistration(supabase, data.user)
        window.location.replace(destination)
        return
      }

      setPassword('')
      setSuccess('Open the confirmation link in this browser to finish requesting membership. If you already have an account, log in instead.')
      toast.success('Confirmation email sent.')
    } catch (error) {
      logSupabaseError('Registration submission failed', {
        message: error instanceof Error ? error.message : 'Unexpected error',
      })
      setFormError('Could not complete registration. Please check your connection and try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  function retry() {
    setFormError('')
    setIsLoadingInstitutions(true)
    setReload((current) => current + 1)
  }

  const fieldError = (key: string) =>
    errors[key] ? (
      <p id={`reg-${key}-error`} role="alert" className="text-status-rejected mt-1.5 text-[13px]">
        {errors[key]}
      </p>
    ) : null

  return (
    <div className="w-full max-w-xl overflow-hidden bg-card py-6 sm:py-10">
      <h1 className="text-[30px] leading-tight font-semibold tracking-[-.05em] sm:text-[36px]">Create your account</h1>
      <p className="text-ink-muted mt-2 text-sm leading-6 sm:text-[15px]">
        Verify your email, then wait for your campus administrator to approve access. Manager requests need separate approval.
      </p>

      <form onSubmit={onSubmit} noValidate className="mt-6 space-y-5">
        <div>
          <label htmlFor="reg-role" className="mb-1.5 block text-[13px] font-medium">
            What do you want to do?
          </label>
          <NativeSelect
            id="reg-role"
            value={requestedRole}
            onChange={(event) =>
              setRequestedRole(event.target.value as 'student' | 'resource_owner')
            }
            disabled={isSubmitting}
            required
          >
            <option value="student">Book a resource · Student / Researcher</option>
            <option value="resource_owner">Manage resources · Equipment manager</option>
          </NativeSelect>
        </div>
        <div>
          <label htmlFor="reg-name" className="mb-1.5 block text-[13px] font-medium">
            Full name
          </label>
          <Input
            id="reg-name"
            maxLength={120}
            className="h-11"
            autoComplete="name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? 'reg-name-error' : undefined}
          />
          {fieldError('name')}
        </div>
        <div>
          <label htmlFor="reg-email" className="mb-1.5 block text-[13px] font-medium">
            Institutional email
          </label>
          <Input
            id="reg-email"
            name="email"
            maxLength={254}
            className="h-11"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? 'reg-email-error' : undefined}
          />
          {fieldError('email')}
        </div>
        <div>
          <label htmlFor="reg-institution" className="mb-1.5 block text-[13px] font-medium">
            Institution
          </label>
          <NativeSelect
            id="reg-institution"
            value={institutionId}
            onChange={(e) => setInstitutionId(e.target.value)}
            disabled={isLoadingInstitutions || institutions.length === 0}
            required
            aria-invalid={!!errors.institution}
            aria-describedby={errors.institution ? 'reg-institution-error' : undefined}
          >
            <option value="">
              {isLoadingInstitutions ? 'Loading institutions…' : 'Choose an institution'}
            </option>
            {institutions.map((item) => (
              <option key={item.id} value={item.id}>{campusName(item.name)}</option>
            ))}
          </NativeSelect>
          {fieldError('institution')}
          <p className="mt-1.5 text-xs text-ink-muted">Campus missing or unnamed? Check with your department office before submitting.</p>
        </div>
        <div>
          <label htmlFor="reg-password" className="mb-1.5 block text-[13px] font-medium">
            Password
          </label>
          <Input
            id="reg-password"
            minLength={8}
            className="h-11"
            placeholder="At least 8 characters"
            type="password"
            autoComplete="new-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={!!errors.password}
            aria-describedby={errors.password ? 'reg-password-error' : undefined}
          />
          {fieldError('password')}
        </div>
        {formError ? (
          <p role="alert" className="text-status-rejected bg-status-rejected-bg rounded-lg px-3 py-2 text-[13px]">
            {formError}
          </p>
        ) : null}
        {success ? (
          <p role="status" className="rounded-lg bg-surface px-3 py-2 text-[13px]">
            {success}
          </p>
        ) : null}
        {institutions.length === 0 && !isLoadingInstitutions ? (
          <p role="status" className="text-ink-muted text-[13px]">
            {formError ? null : 'No institutions are accepting new members. '}
            <button type="button" className="font-medium text-teal hover:underline" onClick={retry}>Retry loading institutions</button>
          </p>
        ) : null}
        <ProgressButton type="submit" size="lg" className="w-full" pending={isSubmitting} pendingLabel="Creating account…" disabled={isLoadingInstitutions || institutions.length === 0}>
          Create account
        </ProgressButton>
      </form>

      <p className="text-ink-muted mt-6 text-center text-sm">
        Already registered?{' '}
        <Link href={authHref('/login', intent)} className="text-teal font-medium hover:underline">
          Log in
        </Link>
      </p>
    </div>
  )
}
