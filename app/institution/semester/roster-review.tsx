'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import { ProgressButton } from '@/components/app/action-progress'
import { NativeSelect } from '@/components/ui/native-select'
import { Input } from '@/components/ui/input'
import { createClient } from '@/lib/supabase/client'
import { formatDate, indiaDate } from '@/lib/format'
import type { Json } from '@/lib/supabase/database.types'

export type DepartmentRule = { department: string; max_days: number; require_roster: boolean }
type Entry = { id: string; email: string; student_id: string; year: number | null; roster: string; expires: string; busy: boolean }
type Action = 'policy' | 'preview' | 'graduate' | 'renew'

export function RosterReview({ campus, departments, policies, today }: {
  campus: string; departments: string[]; policies: DepartmentRule[]; today: string
}) {
  const router = useRouter()
  const [department, chooseDepartment] = useState(departments[0])
  const [preview, setPreview] = useState<Entry[] | null>(null)
  const [mode, setMode] = useState<'renew' | 'graduate'>('renew')
  const [selected, setSelected] = useState<Entry[]>([])
  const [end, setEnd] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [pending, setPending] = useState<Action>()
  const [problem, setProblem] = useState('')
  const [message, setMessage] = useState('')
  const rule = policies.find(item => item.department === department)
  const renew = mode === 'renew'
  const day = (n: number) => indiaDate(Date.parse(today) + n * 86400000)
  const min = day(1)
  const max = day(Math.min((rule?.max_days ?? 366) - 1, 365))

  function reset() {
    setConfirmed(false)
    setSelected([])
    setPreview(null)
    setProblem('')
    setMessage('')
  }

  async function run(action: Action, fields: Record<string, Json>) {
    if (pending) return
    setPending(action)
    reset()
    try {
      const { data, error } = await createClient().rpc('semester', {
        p_action: action, p_data: { ...fields, institution_id: campus, department },
      })
      if (error || data == null) {
        setProblem(error?.code === 'P0001' ? error.message :
          error?.code === '42501' ? 'Verify your administrator session to continue.' : 'Check the details and try again.')
        return
      }
      if (action === 'preview') {
        setPreview(data as Entry[])
        return
      }
      setMessage(action === 'policy' ? 'Department policy saved.' :
        String(data) + (action === 'renew' ? ' renewed. Students have been notified.' : ' graduated. Student access ended.'))
      router.refresh()
    } catch {
      setProblem('Connection interrupted. Check recent changes before retrying.')
    } finally {
      setPending(undefined)
    }
  }

  function saveRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const remove = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'remove'
    void run('policy', { max_days: remove ? '' : String(form.get('days')), require_roster: form.has('match') })
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!confirmed || !selected.length) return
    void run(mode, { rows: selected.map(({ id, expires, roster }) => ({ id, expires, roster })), confirm: mode, until: end })
  }

  return <section className="surface-panel space-y-4 p-4 text-sm sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">Department access</h2>
      <Link className="inline-flex min-h-11 items-center font-medium text-link underline" href="/institution/access?view=roster">Review or import roster</Link>
    </div>
    <fieldset disabled={!!pending} className="min-w-0 space-y-4 [&_input:not([type=checkbox])]:min-h-11 [&_select]:min-h-11">
      <label className="block font-medium">Department
        <NativeSelect value={department} onChange={event => { reset(); chooseDepartment(event.target.value); setEnd('') }}>
          {departments.map(item => <option key={item}>{item}</option>)}
        </NativeSelect>
      </label>
      <details className="rounded-lg border border-line px-4">
        <summary className="cursor-pointer py-3 font-medium">
          {rule ? 'Approval window · ' + rule.max_days + ' days' + (rule.require_roster ? ' · Roster required' : '') : 'Approval rules · Campus defaults'}
        </summary>
        <form key={department + JSON.stringify(rule)} className="space-y-3 pb-4" onSubmit={saveRule}>
          <p className="text-ink-muted">Applies to new approvals and extensions. Current enrollments keep their existing end dates.</p>
          <label className="block">Maximum days including the approval date
            <Input type="number" name="days" min={1} max={1826} required defaultValue={rule?.max_days ?? 180} />
          </label>
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" name="match" className="size-5 shrink-0 accent-action" defaultChecked={rule?.require_roster ?? true} />
            Require a roster match even for university email addresses
          </label>
          <div className="flex flex-wrap gap-2">
            <ProgressButton pending={pending === 'policy'} pendingLabel="Saving…" type="submit">Save rules</ProgressButton>
            {rule && <ProgressButton pending={pending === 'policy'} pendingLabel="Saving…" variant="outline" type="submit" formNoValidate value="remove">Restore defaults</ProgressButton>}
          </div>
        </form>
      </details>
      <form className="space-y-3 border-t border-line pt-4" onSubmit={event => {
        event.preventDefault()
        void run('preview', { q: String(new FormData(event.currentTarget).get('q') || '').trim() })
      }}>
        <h3 className="font-semibold">Review approved students</h3>
        <p className="text-ink-muted">Only enrollments matching the roster by email, student ID and department are shown.</p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-0 grow">Email or student ID (optional)
            <Input key={department} name="q" maxLength={254} type="search" onChange={reset}/>
          </label>
          <ProgressButton pending={pending === 'preview'} pendingLabel="Checking…" variant="outline" type="submit">Preview students</ProgressButton>
        </div>
      </form>
      {preview?.length === 0 && <p role="status">No matching approved students. Check the roster or try another search.</p>}
      {!!preview?.length && <form onSubmit={submit} className="space-y-4">
        {preview.length > 100 && <p>Showing the first 100 matches. Search by email or ID for others.</p>}
        <label className="block">Change
          <NativeSelect value={mode} onChange={event => {
            setMode(event.target.value === 'renew' ? 'renew' : 'graduate')
            setSelected([])
            setConfirmed(false)
          }}>
            <option value="renew">Extend enrollment</option><option value="graduate">Graduate students</option>
          </NativeSelect>
        </label>
        {renew ? <>
          <label className="block">New end date (IST)
            <Input type="date" min={min} max={max} required value={end}
              onChange={event => { setSelected([]); setConfirmed(false); setEnd(event.target.value) }} />
          </label>
          <p className="text-ink-muted">Choose a later date through {formatDate(max)}. The verified roster must cover the new date.</p>
        </> : <p className="text-status-rejected">Graduation revokes student access and linked campus visits, removes the roster entry and notifies the student. Resolve open bookings first.</p>}
        <ul className="max-h-96 divide-y divide-line overflow-auto rounded-lg border border-line px-3">
          {preview.slice(0,100).map(row => {
            const block = renew ? !end ? 'Choose a date first' : end > row.roster ? 'Update roster first' :
              end <= row.expires ? 'Already covered' : '' : row.busy ? 'Open bookings' : ''
            return <li key={row.id}>
              <label className="flex items-start gap-3 py-3">
                <input type="checkbox" className="mt-1 size-5 shrink-0 accent-action" disabled={!!block}
                  checked={selected.some(item => item.id === row.id)} onChange={event => {
                    setSelected(event.target.checked ? [...selected, row] : selected.filter(item => item.id !== row.id))
                    setConfirmed(false)
                  }}/>
                <span>{row.email} · {row.student_id}{row.year && ' · Year ' + row.year}
                  <span className="block text-ink-muted">Access through {formatDate(row.expires)} · Roster through {formatDate(row.roster)}</span>
                  {block && <span className="block font-medium text-status-pending">{block}</span>}
                </span>
              </label>
            </li>
          })}
        </ul>
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" className="size-5 shrink-0 accent-action" required disabled={!selected.length}
            checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
          I confirm {renew ? 'renewal' : 'graduation'} for the selected students ({selected.length})
        </label>
        <ProgressButton type="submit" disabled={!confirmed || !selected.length} pending={pending === mode}
          pendingLabel="Updating…" variant={renew ? 'default' : 'destructive'}>{renew ? 'Renew enrollment' : 'Confirm graduation'}</ProgressButton>
      </form>}
    </fieldset>
    {pending && <p role="status">Checking university records…</p>}
    {problem && <p role="alert" className="text-status-rejected">{problem}</p>}
    {message && <p role="status" className="text-status-approved">{message}</p>}
  </section>
}
