'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useState } from 'react'
import { ArrowUpRight, ChevronDown } from 'lucide-react'
import { CATEGORIES } from '@/lib/types'

const cards = [
  ['Robotics',0], ['Fabrication',1], ['Electronics',2], ['Research labs',5],
  ['Computing',4], ['Materials',3], ['Metrology',6], ['Workspaces',7],
] as const

export function Categories({ counts }: { counts: [string, number][] }) {
  const entries = counts.filter(([, n]) => n > 0).map(([name, count]) => {
    const index = cards.findIndex(([, key]) => CATEGORIES[key] === name)
    return { name, count, index, label: cards[index]?.[0] ?? name }
  })
  const [all, setAll] = useState(false)
  return (
    <section id="categories" className="container-page scroll-mt-20 pt-12">
      <div className="mb-6 flex items-center justify-between gap-2">
        <h2 className="text-2xl font-semibold tracking-[-.04em] sm:text-3xl">Browse by category</h2>
        {entries.length > 4 && <button className="flex shrink-0 items-center gap-2 py-2 text-sm font-medium text-teal" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : 'View all ' + entries.length} <ChevronDown size={16} className={all ? 'rotate-180' : ''} />
        </button>}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:gap-5 sm:[grid-template-columns:repeat(var(--columns),minmax(0,1fr))]" style={{'--columns': Math.max(2,Math.min(4, entries.length))} as React.CSSProperties}>
        {entries.slice(0,all ? undefined : 4).map(({label,name,count,index:i}) => (
          <Link key={name} href={'/explore?category='+encodeURIComponent(name)} title={name}
            className="group relative isolate aspect-[4/3] sm:max-h-56 sm:w-full overflow-hidden rounded-2xl bg-surface motion-safe:animate-in motion-safe:fade-in">
            {i >= 0 ? <div className="absolute inset-0 -z-10 overflow-hidden motion-safe:transition-transform duration-500 motion-safe:group-hover:scale-105">
              <Image alt="" src={i < 4 ? '/images/categories.png' : '/images/categories-more.png'} width={1448} height={1086}
                sizes="(min-width: 1280px) 600px, (min-width:768px) 50vw, 100vw"
                className="absolute max-w-none" style={{width:'201%',left:i%2?'-100.5%':'0',top:i%4>1?'-100.5%':'0'}} />
            </div> : <div className="absolute inset-0 -z-10 bg-linear-to-br from-teal-soft to-teal/35"/>}
            <div className="absolute inset-0 -z-10 bg-linear-to-r from-white/50 via-white/10 to-transparent"/>
            <span className="absolute top-[9%] left-[7%] max-w-[88%] truncate rounded-md bg-white/95 px-2 py-1 text-sm font-semibold tracking-tight backdrop-blur-md lg:text-lg">{label} · {count}</span>
            <span className="absolute bottom-[9%] left-[7%] grid size-9 place-items-center rounded-full bg-white/90 transition-colors group-hover:bg-navy group-hover:text-white lg:size-10"><ArrowUpRight size={18}/></span>
          </Link>
        ))}
      </div>
    </section>
  )
}

const steps = [
  ['Find', 'Choose the right equipment', 'Search by institution or category. Check the specifications, training requirements and hourly rate before you book.'],
  ['Request', 'Choose your time', 'Sign in with an approved student account and select a time. If the slot is taken, check whether you can join the waiting list.'],
  ['Collect', 'Check the booking status', 'Some bookings need manager approval. Once confirmed, follow the collection instructions and record the condition at handover.'],
  ['Return', 'Complete your handover', 'Return the equipment before the session ends. Record its condition and report any damage or safety concerns.'],
]

export function Guide() {
  const [step,setStep] = useState(0)
  return (
    <section id="how-it-works" className="scroll-mt-16 bg-canvas py-16">
      <div className="container-page grid gap-8 md:grid-cols-2">
        <div>
          <h2 className="text-3xl font-semibold">How it works</h2>
          <div className="relative mt-6 grid max-w-md grid-cols-4 rounded-full border bg-white p-1">
            <span className="absolute inset-y-1 left-1 w-[calc(25%-2px)] rounded-full bg-primary transition-transform duration-300" style={{transform:'translateX('+step*100+'%)'}} />
            {steps.map(([name],i)=><button key={name} aria-pressed={i===step} onClick={()=>setStep(i)} className="relative rounded-full py-3 text-xs font-medium aria-pressed:text-white sm:text-sm">{name}</button>)}
          </div>
        </div>
        <div aria-live="polite" className="min-h-32">
          <div key={step} className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 duration-300">
            <h3 className="text-xl font-semibold">{steps[step][1]}</h3>
            <p className="mt-3 max-w-lg leading-7 text-ink-muted">{steps[step][2]}</p>
          </div>
        </div>
      </div>
    </section>
  )
}
