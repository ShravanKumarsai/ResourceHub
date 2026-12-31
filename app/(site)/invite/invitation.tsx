'use client'

import { useEffect, useState, useTransition } from 'react'
import { Input } from '@/components/ui/input'
import { ProgressButton } from '@/components/app/action-progress'
import { createClient } from '@/lib/supabase/client'
import { isUuid } from '@/lib/auth/access'
import { formatDateTime, formatDate } from '@/lib/format'

type Offer = { kind: string; campus: string; department: string; expires: string; student: string; until: string }

export function Invitation() {
  const [offer, setOffer] = useState<Offer & { token: string }>()
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [pending, start] = useTransition()
  useEffect(() => {
    let active = true
    const token = location.hash.slice(1)
    const unavailable =
      'Check your verified email, two-step sign-in and original link. Ask your college for a fresh invitation if it expired.'
    if (!isUuid(token)) setError(unavailable)
    else
      void createClient()
        .rpc('campus_setup', { p_action: 'inspect', p_data: { token } })
        .then(({ data }) => {
          if (!active) return
          if (!data) setError(unavailable)
          else setOffer({ ...(data as unknown as Offer), token })
        })
    return () => {
      active = false
    }
  }, [])
  if (error) return <p role="alert">{error}</p>
  if (!offer) return <p role="status">Checking invitation…</p>
  if (submitted) return <p role="status">Your application is awaiting review by {offer.campus}.</p>
  const student = offer.kind === 'student'
  return (
    <form
      className="surface-panel space-y-4 p-5"
      onSubmit={(event) => {
        event.preventDefault()
        const year = String(new FormData(event.currentTarget).get('year') ?? '')
        start(async () => {
          const { error } = await createClient().rpc('campus_setup', {
            p_action: 'accept',
            p_data: { token: offer.token, year },
          })
          if (error)
            setError(
              'Could not submit. Check for a pending application or an existing membership and contact the university.',
            )
          else {
            history.replaceState(history.state, '', '/invite')
            setSubmitted(true)
          }
        })
      }}
    >
      <h2 className="text-xl font-semibold">
        {offer.campus} · {student ? 'Student' : 'Resource manager'}
      </h2>
      <p>Invitation expires {formatDateTime(offer.expires)}. Your institution must approve your access.</p>
      {student && (
        <>
          <p>
            {offer.student} · {offer.department} · Through {formatDate(offer.until)}
          </p>
          <label className="block">
            Current academic year
            <Input required maxLength={32} name="year" />
          </label>
        </>
      )}
      <ProgressButton type="submit" pending={pending} pendingLabel="Applying…">
        Submit for review
      </ProgressButton>
    </form>
  )
}
