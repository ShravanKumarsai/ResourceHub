'use client'

import { RouteLink as Link } from '@/components/ui/route-link'
import { useState } from 'react'
import { ArrowRight, BookOpen, CalendarPlus, ChevronDown, ClipboardCheck, Layers, PackageCheck, Search } from 'lucide-react'
import { CATEGORY_ICON } from '@/lib/categories'

const guides = [
  ['Robotics', 0, 'Check payload, reach and gripper compatibility. Allow time to test the motion path with a supervisor.'],
  ['Fabrication', 1, 'Bring your part dimensions, material and design file. Include machine setup and cleanup in your request.'],
  ['Electronics', 2, 'Match voltage, bandwidth and probe ratings to your circuit. Check which leads and adapters the bench includes.'],
  ['Research labs', 5, 'Check sample preparation rules, required magnification and the induction needed to work in the lab.'],
  ['Computing', 4, 'Estimate memory, compute time and storage before choosing a session.'],
  ['Materials', 3, 'Confirm the test standard, loading range and sample dimensions with the operator.'],
  ['Metrology', 6, 'Check the measuring range, resolution and calibration date for your tolerance.'],
  ['Workspaces', 7, 'Check capacity, bench space, ventilation and the tools included in the room.'],
] as const

export function Categories({ counts }: { counts: [string, number][] }) {
  const [expanded, setExpanded] = useState(false)
  const live = counts.filter(([,count]) => count > 0).sort(([a,x],[b,y]) => y-x || a.localeCompare(b))
  return (
    <section id="categories" className="scroll-mt-20 border-b border-line">
      <div className="container-page flex flex-wrap items-center gap-x-7 gap-y-2 py-5">
        {live.length > 0 && <>
          <h2 className="text-lg font-semibold tracking-tight">Browse by category</h2>
          <div className="flex min-w-0 flex-wrap gap-2">
            {live.map(([name,count])=>{
              const Icon = Object.hasOwn(CATEGORY_ICON,name) ? CATEGORY_ICON[name] : Layers
              return <Link href={'/explore?category='+encodeURIComponent(name)} key={name}
                className="flex min-h-11 max-w-full items-center gap-2.5 rounded-lg border border-transparent bg-teal-soft px-3 text-sm font-medium text-link transition-colors hover:border-link">
                <Icon className="size-5 shrink-0 text-teal" aria-hidden />
                <span className="wrap-anywhere">{name}</span>
                <span className="rounded-md bg-white px-2 py-0.5 text-xs tabular-nums">{count}<span className="sr-only"> listings</span></span>
              </Link>
            })}
          </div>
        </>}
        <button type="button" aria-controls="equipment-guides" aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="group flex min-h-11 items-center gap-2 rounded-lg text-sm font-medium text-link hover:underline md:ml-auto">
          <BookOpen size={17} aria-hidden /> Equipment guides
          <ChevronDown size={16} aria-hidden className="motion-safe:transition-transform group-aria-expanded:rotate-180" />
        </button>
        <div id="equipment-guides" hidden={!expanded} className="w-full border-t border-line-muted pt-5 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1 duration-200">
          <p className="text-sm text-ink-muted">Planning tips for common projects. Check the catalogue for published listings.</p>
          <dl className="mt-4 grid gap-5 pb-3 sm:grid-cols-2 lg:grid-cols-4">
            {guides.map(([label,key,advice])=><div key={key}>
              <dt className="font-medium">{label}</dt><dd className="mt-1 text-sm leading-6 text-ink-muted">{advice}</dd>
            </div>)}
          </dl>
        </div>
      </div>
    </section>
  )
}

const steps = [
  ['Find', 'Choose a resource', 'Search by institution or category. Check the specifications, training requirements and hourly rate before you book.'],
  ['Request', 'Choose your time', 'Sign in with an approved student account and select a time. If the slot is taken, check whether you can join the waiting list.'],
  ['Collect', 'Check the booking status', 'Some bookings need manager approval. When your approved session starts, open Collect & return and record the condition before use.'],
  ['Return', 'Complete your handover', 'Check the deadline in Collect & return. Bring the equipment back, record its condition and submit the return for inspection.'],
]

const icons = [Search, CalendarPlus, PackageCheck, ClipboardCheck]

export function Guide() {
  const [step, setStep] = useState(0)
  return (
    <section id="how-it-works" className="container-page scroll-mt-20 py-10 md:py-16">
      <div className="grid gap-8 md:grid-cols-2 lg:gap-20">
        <div>
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">How it works</h2>
          <div role="group" aria-label="Booking steps" className="relative mt-6 grid grid-cols-4 rounded-xl bg-surface p-1.5">
            <span aria-hidden className="absolute inset-y-1.5 left-1.5 w-[calc(25%-3px)] rounded-lg bg-navy shadow-sm motion-safe:transition-transform motion-safe:duration-200"
              style={{ transform: 'translateX(' + step * 100 + '%)' }} />
            {steps.map(([name], i) => {
              const Icon = icons[i]
              return <button key={name} aria-pressed={i === step} onClick={() => setStep(i)}
                className="relative flex flex-col items-center justify-center gap-2 rounded-lg py-3 text-xs font-medium text-ink-muted hover:text-link aria-pressed:text-white motion-safe:transition-colors sm:text-sm lg:flex-row">
                <Icon size={18} aria-hidden className={i === step ? 'text-emphasis' : undefined} />{name}
              </button>
            })}
          </div>
        </div>
        <div aria-live="polite" aria-atomic="true" className="min-h-44">
          <div key={step} className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 duration-200">
            <div className="flex items-center gap-3">
              <p className="eyebrow">Step {step + 1} of 4</p>
              <span aria-hidden className="flex gap-1">
                {steps.map(([name], i) => <span key={name} className={`h-1.5 w-5 rounded-full ${i <= step ? 'bg-action' : 'bg-line'}`} />)}
              </span>
            </div>
            <h3 className="mt-2 text-2xl font-semibold tracking-tight">{steps[step][1]}</h3>
            <p className="mt-2 max-w-lg leading-7 text-ink-muted">{steps[step][2]}</p>
          </div>
          <Link href="/explore" className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-link hover:underline">
            Explore resources <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  )
}
