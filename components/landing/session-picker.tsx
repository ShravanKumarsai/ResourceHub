'use client'

import { Popover } from '@base-ui/react/popover'
import { CalendarDays, ChevronDown, X } from 'lucide-react'
import { useState } from 'react'
import { formatDate, indiaDate } from '@/lib/format'
import { dayAfter } from '@/lib/resources/schedule'
import { Button } from '@/components/ui/button'
import styles from './landing.module.css'

const empty = { date: '', minutes: 60 }

export function SessionPicker() {
  const [open, setOpen] = useState(false)
  const [session, setSession] = useState(empty)
  const [draft, setDraft] = useState(empty)
  const [today, setToday] = useState('')

  function changeOpen(next: boolean) {
    if (next) {
      setDraft(session)
      setToday(indiaDate())
    }
    setOpen(next)
  }

  return <>
    {session.date && <>
      <input type="hidden" name="date" value={session.date} />
      <input type="hidden" name="minutes" value={session.minutes} />
    </>}
    <Popover.Root modal open={open} onOpenChange={changeOpen}>
      <Popover.Trigger type="button" className={styles.when} data-selected={!!session.date}>
        <CalendarDays size={16} aria-hidden />
        {session.date ? formatDate(session.date, { year: false }) + ' · ' + session.minutes + ' min' : 'Any date'}
        <ChevronDown size={16} aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Backdrop className={styles.pickerBackdrop} />
        <Popover.Positioner positionMethod="fixed" align="start" sideOffset={8} collisionPadding={12} className={`${styles.pickerPosition} z-50`}>
          <Popover.Popup className={styles.picker}>
            <div className="flex items-center justify-between">
              <Popover.Title className="text-lg font-semibold">Plan a session</Popover.Title>
              <Popover.Close aria-label="Close date picker" className="-mr-2 grid size-11 place-items-center rounded-lg hover:bg-surface">
                <X size={18} aria-hidden />
              </Popover.Close>
            </div>
            <Popover.Description className="mb-3 text-sm leading-5 text-ink-muted">
              Approved students can check campus openings in IST.
            </Popover.Description>
            <form className="grid gap-3 text-sm" onSubmit={event => {
              event.preventDefault()
              event.stopPropagation()
              setSession(draft)
              setOpen(false)
            }}>
              <div className="grid grid-cols-2 gap-2">
                {['Today', 'Tomorrow'].map((name, i) => {
                  const date = today && dayAfter(today, i)
                  return <button key={name} type="button" aria-pressed={draft.date === date}
                    onClick={() => setDraft({ ...draft, date })}
                    className="min-h-11 rounded-lg bg-surface font-medium transition-colors hover:bg-line aria-pressed:bg-navy aria-pressed:text-white">
                    {name}
                  </button>
                })}
              </div>
              <label className="grid min-w-0 gap-1 font-medium">Date (IST)
                <input required type="date" min={today} value={draft.date} className="h-11 w-full min-w-0 rounded-lg border border-input bg-white px-2"
                  onChange={e => setDraft({ ...draft, date: e.target.value })} />
              </label>
              <label className="grid gap-1 font-medium">Session length
                <select value={draft.minutes} className="h-11 rounded-lg border border-input bg-white px-2"
                  onChange={e => setDraft({ ...draft, minutes: Number(e.target.value) })}>
                  {[15,30,45,60,90,120,150,180,240,300,360,420,480].map(value =>
                    <option key={value} value={value}>{value} minutes</option>)}
                </select>
              </label>
              <div className={`${styles.pickerActions} mt-1 flex items-center justify-between gap-2`}>
                <Button type="button" variant="ghost" onClick={() => { setSession(empty); setOpen(false) }}>Clear</Button>
                <Button type="submit" disabled={!draft.date || draft.date < today}>Apply date</Button>
              </div>
            </form>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  </>
}
