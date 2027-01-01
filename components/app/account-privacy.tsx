'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { NativeSelect } from '@/components/ui/native-select'
import { ConfirmAction } from '@/components/app/confirm-action'
import { Download } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'

const HISTORY = 'resourcehub:public-visits:v1'
const DISABLED = 'resourcehub:hide-history'

type Request = { id: string; membership_id: string; status: string; kind: string; updated_at: string }

export function AccountPrivacy({ campuses, requests }: {
  campuses: { id: string; name: string }[]
  requests: Request[] | null
}) {
  const [history, setHistory] = useState(requests)
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState('')
  async function submit(form: FormData) {
    if (pending) return
    setPending(true)
    try {
      const { data, error } = await createClient().from('account_requests').insert({
        membership_id: String(form.get('campus')), kind: form.get('kind') === 'removal' ? 'removal' : 'correction',
      }).select('id,membership_id,status,kind,updated_at').single()
      if (error?.code === '23505') return setFeedback('This request is already open. Refresh to see the current status.')
      if (error || !data) throw error
      setHistory([data, ...history ?? []])
      setFeedback('Request submitted. Your campus administrator can review it in the directory.')
    } catch {
      setFeedback('Could not submit. Check your connection and try again.')
    } finally {
      setPending(false)
    }
  }
  const [paused, setPaused] = useState<boolean | null>(null)
  const [message, setMessage] = useState('')

  useEffect(() => {
    try {
      setPaused(Boolean(sessionStorage.getItem(DISABLED)))
    } catch {
      setMessage('This browser does not allow access to tab history.')
    }
  }, [])

  function toggleHistory() {
    try {
      if (paused) sessionStorage.removeItem(DISABLED)
      else {
        sessionStorage.removeItem(HISTORY)
        sessionStorage.setItem(DISABLED, '1')
      }
      setMessage(paused ? 'Recently viewed listings are enabled.' : 'History cleared and paused for this tab.')
      setPaused(!paused)
    } catch {
      setMessage('Could not change this tab’s history settings.')
    }
  }

  return (
    <section className="surface-panel mt-6 space-y-4 p-5 text-sm leading-6" aria-labelledby="account-privacy">
      <h2 className="text-base font-semibold" id="account-privacy">Privacy and data</h2>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-ink-muted">
          Download your profile, memberships, personal bookings, notifications, delivery preferences and saved resources.
          The export excludes staff reviews, evidence, local lists and other members’ profiles. Keep the file private. If prompted, sign in again, then choose Download my data in Security within 15 minutes.
        </p>
        <a className={buttonVariants({ variant: 'outline', className: 'min-h-11' })} href="/api/account/export">
          <Download aria-hidden="true" /> Download my data (JSON)
        </a>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="max-w-xl text-ink-muted">
          Recent suggestions use up to four public listings viewed in this tab. Clearing history leaves saved resources intact.
        </p>
        <Button type="button" variant="outline" className="min-h-11" disabled={paused === null} onClick={toggleHistory}>
          {paused ? 'Resume history for this tab' : 'Clear and pause tab history'}
        </Button>
        <ConfirmAction title="Clear local project lists?" description="This removes project lists saved in this browser for all users. Your account favorites stay saved."
          action="clear lists" destructive onConfirm={() => {
            try {
              localStorage.removeItem('resourcehub:public-projects:v1')
              setMessage('Project lists cleared in this browser.')
            } catch { setMessage('This browser blocked access to local lists.') }
          }}>Clear local project lists</ConfirmAction>
        <span className={message ? 'w-full text-ink-muted' : 'sr-only'} role="status">{message}</span>
      </div>
      <details className="border-t border-line pt-4">
        <summary className="cursor-pointer font-medium">How long records stay</summary>
        <dl className="mt-3 grid gap-3 text-ink-muted sm:grid-cols-[10rem_1fr]">
          <dt>Bookings and returns</dt><dd>Kept for campus accountability. A pending return may delay removal.</dd>
          <dt>Incidents and evidence</dt><dd>Retained for investigation and review. A legal hold can prevent deletion until released.</dd>
          <dt>Notifications</dt><dd>Marking an alert read keeps it in your account. Delivery preferences affect future messages.</dd>
          <dt>Browser history</dt><dd>Recent visits last for this tab. Project lists stay in this browser until cleared.</dd>
        </dl>
        <p className="mt-3">There is no guaranteed automatic deletion date. Ask your campus for the retention period that applies to your request.</p>
      </details>
      <h3 className="font-semibold">Request a correction or removal</h3>
      <p className="text-ink-muted">This opens a review with one campus. A request never deletes records automatically.
        Your administrator may contact you to confirm your identity or clarify a hold.</p>
      {campuses.length > 0 && <form action={submit} className="flex flex-wrap items-end gap-3">
        <label>Campus<NativeSelect name="campus" className="mt-1" required>
          {campuses.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
        </NativeSelect></label>
        <label>Request<NativeSelect name="kind" className="mt-1"><option value="correction">Correct records</option>
          <option value="removal">Review account removal</option></NativeSelect></label>
        <Button type="submit" disabled={pending}>{pending ? 'Submitting…' : 'Submit request'}</Button>
      </form>}
      <p role="status">{feedback}</p>
      {history === null && <p role="alert">Request history unavailable. Refresh to retry.</p>}
      {history?.map(entry => <p key={entry.id} className="border-t border-line pt-2">
        {campuses.find(item => item.id === entry.membership_id)?.name} · {entry.kind} · <strong>{entry.status.replace('_',' ')}</strong>
        {' · '}{new Date(entry.updated_at).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'})}
      </p>)}
    </section>
  )
}
