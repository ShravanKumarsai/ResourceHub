'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { manageRepair, type ManagerHandover } from '@/app/bookings/handover-history'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'

export function RepairDialog({ record, close, saved }: {
  record: ManagerHandover
  close: () => void
  saved: () => void
}) {
  const finishing = !!record.repairStartedAt
  const [summary, setSummary] = useState('')
  const [checked, setChecked] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const ready = !finishing || (checked && summary.trim().replace(/\s+/g, ' ').length >= 10)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!ready || saving) return
    setSaving(true)
    setError('')
    try {
      const result = await manageRepair(record.bookingId, finishing ? 'finish' : 'start', summary, checked)
      if ('error' in result) {
        setError(result.error)
        return
      }
      toast.success(!finishing ? 'Maintenance started' : result.paused
        ? 'Repair recorded. Another repair is still open.' : 'Repair completed. Maintenance hold removed.')
      saved()
    } catch {
      setError('Could not confirm the change. Refresh before trying again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !saving) close() }}>
      <DialogContent showCloseButton={!saving} className="grid-cols-1">
        <form onSubmit={submit} className="grid min-w-0 grid-cols-1 gap-4 wrap-anywhere" aria-busy={saving}>
          <DialogHeader className="pr-5">
            <DialogTitle>{finishing ? 'Complete repair' : 'Start maintenance'}</DialogTitle>
            <DialogDescription>{record.resourceName}</DialogDescription>
          </DialogHeader>
          <p className="rounded-lg bg-canvas p-3 whitespace-pre-wrap">{record.returnReview?.notes || record.checkIn?.notes || 'Damage reported at return'}</p>
          {finishing ? <>
            <div>
              <label htmlFor="repair-summary" className="font-medium">Repair and safety check</label>
              <Textarea id="repair-summary" required rows={3} maxLength={1000} value={summary}
                aria-describedby="repair-help" disabled={saving} onChange={event => setSummary(event.target.value)} />
              <p id="repair-help" className="mt-1 text-xs text-ink-muted">Describe the fix and test in at least 10 characters. The returning student can see this summary.</p>
            </div>
            <label className="flex items-start gap-2">
              <input type="checkbox" required className="mt-1 accent-teal" checked={checked} disabled={saving}
                onChange={event => setChecked(event.target.checked)} />
              I inspected the repair and verified safe operation.
            </label>
            <p>When the last repair closes, eligible confirmed bookings move to preferred times before waiting-list offers resume. Other restrictions still apply.</p>
          </> : <p>Pause bookings, approvals and checkout until the repair is complete. Existing reservations stay on file and affected students will be notified.</p>}
          {error && <p role="alert" className="text-status-rejected">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={close}>Cancel</Button>
            <Button type="submit" disabled={!ready || saving}>{saving ? 'Saving…' : finishing ? 'Complete repair' : 'Pause bookings'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
