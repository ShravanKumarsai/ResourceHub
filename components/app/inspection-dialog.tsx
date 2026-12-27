'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { manageRepair, reviewHandover, type ManagerHandover } from '@/app/bookings/handover-history'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { CONDITION_LABEL, formatDateTime } from '@/lib/format'
import type { ConditionRating } from '@/lib/types'

export function InspectionDialog({ record, close, saved }: {
  record: ManagerHandover
  close: () => void
  saved: () => void
}) {
  const [rating, setRating] = useState<ConditionRating>()
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const returning = !!record.checkedInAt
  const maintenance = returning && rating === 'damaged'
  const report = returning ? record.checkIn : record.checkOut
  if (!report) return null
  const required = rating && (rating === 'damaged' || rating !== report.rating)
  const ready = rating && (!required || notes.trim().replace(/\s+/g, ' ').length >= 10)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!rating || !ready || saving) return
    setSaving(true)
    setError('')
    try {
      const result = maintenance
        ? await manageRepair(record.bookingId, 'confirm', notes)
        : await reviewHandover({
            bookingId: record.bookingId, phase: returning ? 'return' : 'checkout', rating, notes,
          })
      if ('error' in result) {
        setError(result.error)
        return
      }
      toast.success(maintenance ? 'Return confirmed and bookings paused' : returning ? 'Return confirmed' : 'Checkout verified')
      saved()
    } catch {
      setError('Save could not be confirmed. Close the form and refresh before trying again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !saving) close() }}>
      <DialogContent showCloseButton={!saving} className="grid-cols-1 sm:max-w-lg">
        <form className="grid min-w-0 grid-cols-1 gap-4 wrap-anywhere" onSubmit={submit} aria-busy={saving}>
          <DialogHeader className="pr-5">
            <DialogTitle>{returning ? 'Confirm return' : 'Verify checkout'}</DialogTitle>
            <DialogDescription>{record.resourceName} · {record.studentName}</DialogDescription>
          </DialogHeader>
          <div className="rounded-lg bg-canvas p-3 text-sm">
            <p>Student reported <strong>{report.rating.replace(/_/g, ' ')}</strong></p>
            {report.notes && <p className="mt-1 whitespace-pre-wrap text-ink-muted">{report.notes}</p>}
            {returning && record.checkoutReview && <p className="mt-2">Manager at checkout · {record.checkoutReview.rating.replace(/_/g, ' ')}</p>}
          </div>
          <details className="rounded-lg border p-3 text-sm">
            <summary className="cursor-pointer font-semibold">{returning ? 'Compare collection and return' : 'Review collection evidence'}</summary>
            {[record.checkOut, record.checkIn].map((item, index) => item && <div key={index} className="mt-2 space-y-1 border-t pt-2">
              <p className="font-medium">{index ? 'Return' : 'Collection'} · {formatDateTime(item.recordedAt)} · {item.rating.replace(/_/g, ' ')}</p>
              <p>{item.checklist.join(', ')}</p>
              {item.notes && <p>{item.notes}</p>}
              {item.evidence.map((file,i) => <a key={file.path} className="block underline" href={file.url} target="_blank" rel="noreferrer">{index ? 'Return' : 'Collection'} attachment {i+1}</a>)}
              {item.unavailableEvidence > 0 && <p>Some attachments are unavailable. Refresh to retry.</p>}
            </div>)}
          </details>
          <fieldset className="min-w-0" disabled={saving}>
            <legend className="mb-2 font-semibold">Condition you observed</legend>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(CONDITION_LABEL) as ConditionRating[]).map(key => (
                <label key={key} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border p-2 has-checked:border-teal has-checked:bg-teal-soft">
                  <input type="radio" name="rating" className="accent-teal" checked={rating === key}
                    onChange={() => { setRating(key); setError('') }} />
                  {CONDITION_LABEL[key]}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label className="mb-1.5 block font-medium" htmlFor="inspection-notes">
              Inspection notes {required ? '(required)' : '(optional)'}
            </label>
            <Textarea id="inspection-notes" rows={3} value={notes} maxLength={2000} disabled={saving}
              onChange={e => { setNotes(e.target.value); setError('') }} aria-describedby="inspection-help" />
            <p id="inspection-help" className="mt-1 text-xs text-ink-muted" aria-live="polite">
              {required && 'Describe the damage or difference in at least 10 characters. '}The student can see this review.
            </p>
          </div>
          {returning && rating === 'damaged' && (
            <div className="rounded-lg bg-status-pending-bg p-3 text-sm">
              <label className="flex items-start gap-2 font-semibold">
                <input type="checkbox" className="mt-1 accent-teal" checked disabled />
                Place under maintenance
              </label>
              <p className="mt-1" aria-live="polite">Booking and checkout stay paused until a manager records a repair and safety check. Existing reservations stay on file.</p>
            </div>
          )}
          <p className="text-sm">{returning ? 'Confirm only after you receive and inspect the resource.' : 'Verify only after you see the student collect the resource.'} This review is final.</p>
          {error && <p role="alert" className="text-status-rejected">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={close}>Cancel</Button>
            <Button type="submit" disabled={!ready || saving}>{saving ? 'Saving…' : maintenance ? 'Confirm & pause bookings' : returning ? 'Confirm return' : 'Verify checkout'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
