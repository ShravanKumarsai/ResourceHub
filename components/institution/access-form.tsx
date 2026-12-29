'use client'

import { useState, useTransition, type ReactNode } from 'react'
import { toast } from 'sonner'
import { manageAccess } from '@/app/institution/access/actions'
import { maxRosterBytes, readRoster, rosterHeader } from '@/app/institution/access/model'
import { ProgressButton } from '@/components/app/action-progress'
import { Input } from '@/components/ui/input'
import { indiaDate } from '@/lib/format'

export function AccessForm({ campus, action, label, id, children, disabled, danger, onSaved }: {
  campus: string
  action: 'review' | 'profile' | 'roster' | 'partner' | 'partnership'
  label: string
  id?: string
  children: ReactNode
  disabled?: boolean
  danger?: boolean
  onSaved?: () => void
}) {
  const [pending, start] = useTransition()
  const [error, setError] = useState('')
  return <form className="space-y-3 text-sm" onSubmit={event => {
    event.preventDefault()
    if (pending || disabled) return
    const form = event.currentTarget
    const fields = new FormData(form)
    setError('')
    start(async () => {
      try {
        const result = await manageAccess(fields)
        if (result.error) setError(result.error)
        else {
          toast.success(result.success)
          if (action === 'roster' || action === 'partner') form.reset()
          onSaved?.()
        }
      } catch {
        setError('Could not confirm this change. Check your connection and refresh before retrying.')
      }
    })
  }}>
    <input type="hidden" name="institution_id" value={campus} />
    <input type="hidden" name="action" value={action} />
    {id && <input type="hidden" name="id" value={id} />}
    <fieldset disabled={pending} className="min-w-0 space-y-3">{children}</fieldset>
    {error && <p className="text-status-rejected" role="alert">{error}</p>}
    <ProgressButton type="submit" pendingLabel="Saving…" pending={pending} disabled={disabled}
      variant={danger ? 'destructive' : 'default'}>{label}</ProgressButton>
  </form>
}

export function RosterUpload({ campus }: { campus: string }) {
  const [preview, setPreview] = useState<{ csv: string; rows: ReturnType<typeof readRoster> }>()
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  return <AccessForm campus={campus} action="roster" label="Import roster" disabled={!preview || reading} onSaved={() => setPreview(undefined)}>
    <p className="leading-6 text-ink-muted">Use a UTF-8 CSV up to 256 KB with 1–500 students. Enter dates as YYYY-MM-DD.
      {' '}<a className="text-link font-semibold underline" download="enrollment.csv"
        href={'data:text/csv;charset=utf-8,' + encodeURIComponent(rosterHeader + '\r\n')}>Download template</a>
    </p>
    <label className="block">Enrollment CSV
      <Input type="file" disabled={reading} accept=".csv,text/csv" className="mt-1 h-11 py-2"
        onChange={async event => {
          const file = event.currentTarget.files?.[0]
          setError('')
          setPreview(undefined)
          if (!file) return
          setReading(true)
          try {
            if (file.size > maxRosterBytes) throw new Error('Use a file up to 256 KB.')
            const csv = await file.text()
            setPreview({ csv, rows: readRoster(csv, indiaDate()) })
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Could not read this file.')
          } finally {
            setReading(false)
          }
        }} />
    </label>
    {error && <p role="alert" className="text-status-rejected">{error}</p>}
    {preview && <div className="rounded-lg bg-canvas p-3 text-xs leading-5">
      <input type="hidden" name="csv" value={preview.csv} />
      <p role="status" className="font-semibold">{preview.rows.length} ready to import</p>
      <ul className="mt-2 max-h-48 overflow-y-auto">
        {preview.rows.map(r => <li key={r.email}>{r.email} · {r.student_id} · {r.department} · {r.valid_until}</li>)}
      </ul>
      <label className="mt-2 flex min-h-11 items-center gap-2">
        <input type="checkbox" required className="size-5 shrink-0 accent-teal" />
        I checked the entries and understand this updates existing matches.
      </label>
    </div>}
  </AccessForm>
}

export function ShareEnrollment({ campus }: { campus: string }) {
  const [link, setLink] = useState('')
  return <div className="text-sm">
    <button type="button" className="min-h-11 text-left font-semibold text-link underline" onClick={async () => {
      const url = new URL('/access?institution=' + campus + '&kind=student', window.location.origin).href
      try {
        await navigator.clipboard.writeText(url)
        toast.success('Student application link copied.')
      } catch {
        setLink(url)
      }
    }}>Copy student application link</button>
    {link && <Input aria-label="Student application link" readOnly value={link} onFocus={e => e.target.select()} />}
  </div>
}

export function InviteStudent({ campus, email }: { campus: string; email: string }) {
  return <button type="button" className="min-h-11 text-left text-sm font-semibold text-link underline"
    onClick={() => {
      const link = new URL('/access?kind=student&institution=' + campus, window.location.origin)
      const body = 'Apply for student access using the email address in your college roster. Your college will review your enrollment before you can book equipment.\n\n' + link.href
      window.location.href = 'mailto:' + encodeURIComponent(email) + '?subject=ResourceHub%20student%20access&body=' + encodeURIComponent(body)
    }}>Draft invitation</button>
}
