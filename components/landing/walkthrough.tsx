'use client'

import { useState } from 'react'
import { RotateCcw, Microscope, CheckCircle2, Wrench, ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/button'

const roles = ['Student', 'Manager', 'Admin'] as const

export function Walkthrough() {
  const [role, setRole] = useState<typeof roles[number]>('Student')
  const [saved, setSaved] = useState(false)
  const [fixed, setFixed] = useState(false)
  const [checked, setChecked] = useState(false)
  const [backup, setBackup] = useState('13:00')
  return (
    <section id="practice" aria-label="Interactive booking sample" className="scroll-mt-24 rounded-2xl border border-line bg-white p-4 shadow-sm sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <p className="eyebrow text-teal">Interactive sample</p>
        <Button size="sm" variant="ghost" onClick={() => {
          setRole('Student'); setSaved(false); setFixed(false); setChecked(false); setBackup('13:00')
        }}><RotateCcw aria-hidden /> Reset</Button>
      </div>
      <h2 className="mt-2 flex items-center gap-2 text-xl font-semibold"><Microscope aria-hidden /> Microscope · Lab 4</h2>
      <p className="mt-1 text-sm text-ink-muted">Fictional booking · No changes to real schedules.</p>
      <div className="relative my-4 grid grid-cols-3 rounded-xl bg-surface p-1" role="group" aria-label="Sample role">
        <span aria-hidden className="absolute inset-y-1 left-1 w-[calc((100%-8px)/3)] rounded-lg bg-navy motion-safe:transition-transform motion-safe:duration-200"
          style={{ transform: 'translateX(' + roles.indexOf(role) * 100 + '%)' }} />
        {roles.map(r => <button key={r} aria-pressed={role===r} onClick={() => setRole(r)}
          className="relative min-h-11 rounded-lg text-sm font-medium motion-safe:transition-colors aria-pressed:text-white">{r}</button>)}
      </div>
      <p role="status" className={`flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold ${fixed ? 'bg-status-approved-bg text-status-approved' : 'bg-status-maintenance-bg text-status-maintenance'}`}>
        {fixed ? <><CheckCircle2 className="size-5 shrink-0" aria-hidden /> Second choice confirmed · {backup} IST</>
          : <><Wrench className="size-5 shrink-0" aria-hidden /> Under repair · Friday session affected</>}
      </p>
      <div key={role} className="mt-3 space-y-3 text-sm leading-6 motion-safe:animate-in motion-safe:fade-in duration-200">
        {role==='Student' && (saved ? <>
          <p>Friday at 10:00 was your first choice. An earlier confirmation has priority. {fixed ? 'Your one-hour session moved to your backup time.' : 'Your backup will be checked after inspection.'}</p>
          <Button variant="outline" onClick={() => setRole(fixed?'Admin':'Manager')}>{fixed?'See activity':'Review as manager'} <ArrowRight /></Button>
        </> : <>
          <p>Another booking has priority at 10:00. Pick a backup for your one-hour session on Friday.</p>
          <label className="flex flex-wrap items-center justify-between gap-2">Second choice (IST)
            <select value={backup} onChange={e=>setBackup(e.target.value)} className="h-11 rounded-lg border px-3">
              <option>13:00</option><option>15:00</option>
            </select>
          </label>
          <Button onClick={()=>setSaved(true)}>Save sample choices <ArrowRight /></Button>
        </>)}
        {role==='Manager' && (fixed ? <Button onClick={()=>setRole('Admin')}>See activity <ArrowRight /></Button> : !saved ?
          <Button variant="outline" onClick={()=>setRole('Student')}>Choose a backup first</Button> : <>
            <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 shrink-0" checked={checked} onChange={e=>setChecked(e.target.checked)} /> Repair inspected and safe for use</label>
            <Button onClick={()=>setFixed(true)} disabled={!checked}>Finish sample repair</Button>
          </>)}
        {role==='Admin' && <ol className="list-decimal space-y-1 pl-5">
          <li>Repair started. New bookings paused.</li>
          {saved && <li>Student ranked two choices.</li>}
          {fixed && <><li>Manager signed off the inspection.</li><li>10:00 allocated in original confirmation order.</li><li>Backup confirmed at {backup} IST.</li></>}
        </ol>}
      </div>
    </section>
  )
}
