'use client'

import { RouteLink as Link } from '@/components/ui/route-link'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { BriefcaseBusiness, GraduationCap, Microscope, Landmark } from 'lucide-react'
import { ProgressButton } from '@/components/app/action-progress'
import { accessHref, type AccessIntent, authHref, saveIntent, type BookingIntent } from '@/lib/auth/intent'
import { campusName } from '@/lib/auth/campus'
import { completeRegistration } from '@/lib/auth/registration'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { createClient } from '@/lib/supabase/client'
import { logSupabaseError } from '@/lib/supabase/dev-error'

const roles = [
  { value: 'student', label: 'Student', description: 'Book a resource', icon: GraduationCap },
  { value: 'resource_owner', label: 'Manager', description: 'Manage resources', icon: BriefcaseBusiness },
  { value: 'researcher', label: 'Researcher', description: 'Apply for lab access', icon: Microscope },
  { value: 'institution', label: 'Institution', description: 'Register a university', icon: Landmark },
] as const

interface InstitutionOption {
  id: string
  name: string
}

export function RegisterForm({ intent, application }: { intent?: BookingIntent; application?: AccessIntent }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [institutionId, setInstitutionId] = useState('')
  const [requestedRole, setRequestedRole] = useState<typeof roles[number]['value']>(
    application?.kind === 'researcher' || application?.kind === 'institution' ? application.kind : 'student',
  )
  const needsCampus = requestedRole === 'student' || requestedRole === 'resource_owner'
  const suggestedCampus = application?.kind === 'student' ? application.institution : application ? undefined : intent?.campus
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
          if (suggestedCampus && options.some(item => item.id === suggestedCampus)) setInstitutionId(suggestedCampus)
          else if (options.length === 1) setInstitutionId(options[0].id)
        }
      } catch {
        if (active) setInstitutions([])
      } finally {
        if (active) setIsLoadingInstitutions(false)
      }
    }

    void loadInstitutions()
    return () => {
      active = false
    }
  }, [reload, suggestedCampus])

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setFormError('')
    setSuccess('')
    const next: Record<string, string> = {}
    if (name.trim().length < 2 || name.length > 120) next.name = 'Use 2 to 120 characters for your name.'
    const emailField = e.currentTarget.elements.namedItem('email') as HTMLInputElement
    if (!emailField.validity.valid || email.length > 254) next.email = 'Enter a valid email address.'
    if (password.length < 8) next.password = 'Use at least 8 characters.'
    if (needsCampus && !institutionId) next.institution = 'Choose an active institution.'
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
            ...(requestedRole === 'resource_owner'
              ? { institution_id: institutionId, requested_role: requestedRole }
              : { application_intent: {
                  kind: requestedRole,
                  institution: requestedRole === 'student' ? institutionId : application?.institution ?? intent?.campus,
                  resource: application?.resource ?? intent?.resource,
                } }),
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
      setSuccess('Open the confirmation link in this browser to continue. If you already have an account, log in instead.')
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
    <div className="w-full">
      <h1 className="text-[30px] leading-tight font-semibold motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-200 sm:text-[36px]">Create your account</h1>
      <p className="text-ink-muted mt-2 text-sm leading-6 sm:text-[15px]">
        Verify your email first. Your application will be reviewed before you can book or manage resources.
      </p>

      <form onSubmit={onSubmit} noValidate className="mt-6 space-y-5">
        <fieldset disabled={isSubmitting} className="min-w-0">
          <legend className="mb-2 text-sm font-medium">How will you use ResourceHub?</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {roles.map(({ value, label, description, icon: Icon }) => (
              <label key={value} className="group flex cursor-pointer items-center gap-3 rounded-xl border border-line p-3 hover:border-link has-checked:border-link has-checked:bg-teal-soft has-focus-visible:ring-2 has-focus-visible:ring-link has-focus-visible:ring-offset-2 motion-safe:transition-colors">
                <Icon className="size-5 shrink-0 text-ink-muted group-has-checked:text-link motion-safe:transition-transform motion-safe:group-has-checked:scale-110" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{label}</span>
                  <span className="block text-xs leading-5 text-ink-muted">{description}</span>
                </span>
                <input type="radio" name="requested_role" value={value} checked={requestedRole === value}
                  onChange={() => setRequestedRole(value)} className="size-4 shrink-0 accent-link" />
              </label>
            ))}
          </div>
          <p className="mt-3 text-sm leading-5 text-ink-muted" aria-live="polite">
            {requestedRole === 'student' && 'Choose your home college. After verification, submit your student ID and enrollment details. For a visit elsewhere, request your college’s endorsement once approved.'}
            {requestedRole === 'resource_owner' && 'Your university administrator will review your request to manage equipment.'}
            {requestedRole === 'researcher' && 'Use your own email. After verification, choose a university and submit your project for equipment access.'}
            {requestedRole === 'institution' && 'Use your official email. ResourceHub will verify your university and authority before enabling administration.'}
          </p>
        </fieldset>
        <div>
          <label htmlFor="reg-name" className="mb-1.5 block text-sm font-medium">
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
          <label htmlFor="reg-email" className="mb-1.5 block text-sm font-medium">
            {requestedRole === 'researcher' ? 'Email address' : 'Institutional email'}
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
        {needsCampus && <div>
          <label htmlFor="reg-institution" className="mb-1.5 block text-sm font-medium">
            {requestedRole === 'student' ? 'Home institution' : 'Institution'}
          </label>
          <NativeSelect
            id="reg-institution"
            className="h-11"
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
        </div>}
        <div>
          <label htmlFor="reg-password" className="mb-1.5 block text-sm font-medium">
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
          <p role="status" className="rounded-lg bg-status-approved-bg px-3 py-2 text-sm leading-6 text-status-approved motion-safe:animate-in motion-safe:fade-in">
            {success}
          </p>
        ) : null}
        {needsCampus && institutions.length === 0 && !isLoadingInstitutions ? (
          <p role="status" className="text-ink-muted text-[13px]">
            {formError ? null : 'No institutions are accepting new members. '}
            <button type="button" className="font-medium text-teal hover:underline" onClick={retry}>Retry loading institutions</button>
          </p>
        ) : null}
        <ProgressButton type="submit" size="lg" className="w-full" pending={isSubmitting} pendingLabel="Creating account…" disabled={needsCampus && (isLoadingInstitutions || institutions.length === 0)}>
          Create account
        </ProgressButton>
      </form>

      <p className="mt-5 border-t border-line-muted pt-3 text-center text-sm text-ink-muted">
        Already registered?{' '}
        <Link href={application ? accessHref('/login', application) : authHref('/login', intent)} className="inline-flex min-h-11 items-center font-semibold text-link underline-offset-4 hover:underline">
          Log in
        </Link>
      </p>
    </div>
  )
}
