'use client'

import { RouteLink as Link } from '@/components/ui/route-link'
import { useState } from 'react'
import { Layers } from 'lucide-react'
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
  const live = counts.filter(([,count]) => count > 0).sort(([a,x],[b,y]) => y-x || a.localeCompare(b))
  return (
    <section id="categories" className="container-page scroll-mt-20 py-8 sm:py-10">
      {live.length > 0 && <>
        <h2 className="mb-4 text-2xl font-semibold tracking-tight">Browse by category</h2>
        <div className="flex flex-wrap gap-2">
          {live.map(([name,count])=>{
            const Icon = Object.hasOwn(CATEGORY_ICON,name) ? CATEGORY_ICON[name] : Layers
            return <Link href={'/explore?category='+encodeURIComponent(name)} key={name}
              className="flex min-h-14 max-w-full items-center gap-3 rounded-xl border border-line px-4 py-2 font-medium transition-colors hover:border-teal">
              <Icon className="size-5 shrink-0 text-teal" aria-hidden />
              <span className="wrap-anywhere">{name}</span>
              <span className="rounded-md bg-surface px-2 py-1 text-sm tabular-nums">{count}<span className="sr-only"> listings</span></span>
            </Link>
          })}
        </div>
      </>}
      <details className="mt-3">
        <summary className="cursor-pointer py-3 font-medium">Equipment guides</summary>
        <p className="text-sm text-ink-muted">Planning tips for common projects. Check the catalogue for published listings.</p>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {guides.map(([label,key,advice])=><div key={key}>
            <dt className="font-medium">{label}</dt><dd className="mt-1 text-sm leading-6 text-ink-muted">{advice}</dd>
          </div>)}
        </dl>
      </details>
    </section>
  )
}

const steps = [
  ['Find', 'Choose a resource', 'Search by institution or category. Check the specifications, training requirements and hourly rate before you book.'],
  ['Request', 'Choose your time', 'Sign in with an approved student account and select a time. If the slot is taken, check whether you can join the waiting list.'],
  ['Collect', 'Check the booking status', 'Some bookings need manager approval. When your approved session starts, open Collect & return and record the condition before use.'],
  ['Return', 'Complete your handover', 'Check the deadline in Collect & return. Bring the equipment back, record its condition and submit the return for inspection.'],
]

export function Guide() {
  const [step,setStep] = useState(0)
  return (
    <section id="how-it-works" className="scroll-mt-16 bg-canvas py-16">
      <div className="container-page grid gap-8 md:grid-cols-2">
        <div>
          <h2 className="text-3xl font-semibold">How it works</h2>
          <div className="relative mt-6 grid max-w-md grid-cols-4 rounded-full border bg-white p-1">
            <span className="absolute inset-y-1 left-1 w-[calc(25%-2px)] rounded-full bg-primary transition-transform duration-200" style={{transform:'translateX('+step*100+'%)'}} />
            {steps.map(([name],i)=><button key={name} aria-pressed={i===step} onClick={()=>setStep(i)} className="relative rounded-full py-3 text-xs font-medium aria-pressed:text-white sm:text-sm">{name}</button>)}
          </div>
        </div>
        <div aria-live="polite" className="min-h-32">
          <div key={step} className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 duration-200">
            <h3 className="text-xl font-semibold">{steps[step][1]}</h3>
            <p className="mt-3 max-w-lg leading-7 text-ink-muted">{steps[step][2]}</p>
          </div>
        </div>
      </div>
    </section>
  )
}
