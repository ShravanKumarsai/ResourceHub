'use client'

import { validateEvidence } from '@/lib/uploads/validate'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { CONDITION_LABEL } from '@/lib/format'
import type { ConditionRating } from '@/lib/types'

export type ReportInput = {
  rating: ConditionRating
  notes: string
  checklist: string[]
  evidenceFiles: File[]
}

const CHECKLIST = {
  out: ['Equipment powered on and functional', 'Accessories and consumables present', 'Inspected for visible damage', 'Safety briefing acknowledged'],
  in: ['Workspace cleaned', 'Equipment powered down', 'Accessories returned', 'Checked for new damage'],
}

export function ConditionDialog({
  open,
  onOpenChange,
  mode,
  resourceName,
  session,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: 'out' | 'in'
  resourceName: string
  session: string
  onSubmit: (report: ReportInput) => Promise<void>
}) {
  const [rating, setRating] = useState<ConditionRating>('good')
  const [notes, setNotes] = useState('')
  const [checked, setChecked] = useState<string[]>([])
  const [evidenceFiles, setEvidenceFiles] = useState<File[]>([])
  const [submitError, setSubmitError] = useState('')
  const [saving, setSaving] = useState(false)
  const items = CHECKLIST[mode]

  function toggle(item: string) {
    setChecked((c) => (c.includes(item) ? c.filter((x) => x !== item) : [...c, item]))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (saving) return
    if (checked.length === 0) {
      setSubmitError('Select at least one checklist item.')
      return
    }
    if (rating === 'damaged' && notes.trim().length < 10) {
      setSubmitError('Describe the damage in at least 10 characters.')
      return
    }
    setSaving(true)
    setSubmitError('')
    try {
      await validateEvidence(evidenceFiles)
      await onSubmit({
        rating,
        notes: notes.trim(),
        checklist: checked,
        evidenceFiles,
      })
      onOpenChange(false)
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Could not save this condition report.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={saving ? undefined : onOpenChange}>
      <DialogContent showCloseButton={!saving} className="grid-cols-1 p-4 sm:max-w-lg sm:p-6">
        <form onSubmit={submit} onChange={() => setSubmitError('')} aria-busy={saving} className="grid min-w-0 grid-cols-1 gap-4">
          <DialogHeader>
            <DialogTitle className="wrap-anywhere pr-7 text-lg font-semibold">
              {mode === 'out' ? 'Check out' : 'Return'} {resourceName}
            </DialogTitle>
            <DialogDescription>
              {session}
            </DialogDescription>
          </DialogHeader>

          <div>
            <label htmlFor={`rating-${mode}`} className="mb-1.5 block text-sm font-medium">
              Condition
            </label>
            <NativeSelect
              id={`rating-${mode}`}
              disabled={saving} value={rating}
              onChange={(e) => setRating(e.target.value as ConditionRating)}
            >
              {(Object.keys(CONDITION_LABEL) as ConditionRating[]).map((r) => (
                <option key={r} value={r}>
                  {CONDITION_LABEL[r]}
                </option>
              ))}
            </NativeSelect>
          </div>

          <fieldset disabled={saving}>
            <legend className="mb-1.5 text-sm font-medium">Select the checks you completed</legend>
            <div className="space-y-1">
              {items.map((item) => (
                <label key={item} className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm">
                  <input
                    type="checkbox"
                    checked={checked.includes(item)}
                    onChange={() => toggle(item)}
                    className="accent-teal size-4 shrink-0"
                  />
                  {item}
                </label>
              ))}
            </div>
          </fieldset>

          <div>
            <label htmlFor={`notes-${mode}`} className="mb-1.5 block text-sm font-medium">
              Notes <span className="text-ink-muted font-normal">{rating === 'damaged' ? '(required)' : '(optional)'}</span>
            </label>
            <Textarea
              id={`notes-${mode}`}
              maxLength={2000} disabled={saving} value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Anything the next user or the owner should know"
              rows={3}
            />
          </div>

          <div>
            <label htmlFor={`evidence-${mode}`} className="mb-1.5 block text-sm font-medium">
              Evidence <span className="text-ink-muted font-normal">(optional)</span>
            </label>
            <input
              id={`evidence-${mode}`}
              disabled={saving}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={(event) => setEvidenceFiles(Array.from(event.target.files ?? []))}
              className="text-ink-muted block min-w-0 w-full max-w-full text-sm file:mr-3 file:rounded-md file:border file:border-line file:bg-white file:px-3 file:py-1.5"
            />
            <p className="text-ink-muted mt-1 text-xs">
              Up to 8 JPEG, PNG, WebP, or PDF files, 10 MB each.
            </p>
          </div>

          {checked.length === 0 ? <p role="status" className="text-ink-muted text-xs">Select at least one checklist item before submitting.</p> : null}
          {rating === 'damaged' && notes.trim().length < 10 ? <p role="status" className="text-ink-muted text-xs">Describe the damage in at least 10 characters.</p> : null}
          {submitError ? <p role="alert" className="text-status-rejected text-sm">{submitError}</p> : null}

          <DialogFooter className="-mx-4 -mb-4 sm:-mx-6 sm:-mb-6">
            <Button type="button" variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || checked.length === 0 || (rating === 'damaged' && notes.trim().length < 10)}>{saving ? 'Saving…' : mode === 'out' ? 'Confirm checkout' : 'Confirm return'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
