'use client'

import Image from 'next/image'
import { RouteLink as Link } from '@/components/ui/route-link'
import { useState } from 'react'
import { ArrowUpRight, ArrowRight, ChevronDown, Layers } from 'lucide-react'
import { CATEGORIES } from '@/lib/types'
import { CATEGORY_BLURB, CATEGORY_ICON } from '@/lib/categories'
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogTrigger } from '@/components/ui/dialog'
import { buttonVariants } from '@/components/ui/button'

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
  const [all, setAll] = useState(false)
  const available = new Map(counts)
  const entries = guides.map(([label, key, advice], index) => ({
    label, name:CATEGORIES[key] as string, advice:advice as string, index, count:available.get(CATEGORIES[key]) ?? 0,
  })).sort((a,b) => b.count-a.count)
  const other = counts.filter(([name]) => !entries.some(e=>e.name===name))
  return (
    <section id="categories" className="container-page scroll-mt-20 pt-10 pb-12 sm:pt-12 sm:pb-16">
      <div className="mb-5 flex items-center justify-between gap-2">
        <h2 className="text-[21px] font-semibold tracking-[-.045em] sm:text-[30px]">Browse by category</h2>
        <button className="flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-medium hover:underline" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : 'View all'} <ChevronDown aria-hidden size={16} className={all ? 'rotate-180' : ''} />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:gap-x-5 lg:grid-cols-4">
        {entries.slice(0,all ? undefined : 4).map(({label,name,count,index:i,advice}) => {
          const Icon = CATEGORY_ICON[name] ?? Layers
          const contents = <>
            <span className="relative block aspect-[1.6] overflow-hidden rounded-[10px] bg-surface">
              <Image alt="" src={i < 4 ? '/images/categories.png' : '/images/categories-more.png'} width={1448} height={1086}
                sizes="(max-width: 1023px) 96vw, 600px" className="absolute max-w-none motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-[1.04]"
                style={{width:'202%',left:i%2?'-101%':'0',top:i%4>1?'-131%':'-9%'}} />
            </span>
            <span className="mt-3 flex items-center justify-between gap-1 text-[15px] font-semibold tracking-[-.025em] sm:text-lg">
              {label} <ArrowUpRight aria-hidden className="size-[18px] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"/>
            </span>
            {count>0 && <span className="text-ink-muted text-xs">{count} {count===1?'listing':'listings'}</span>}
          </>
          const style='group min-w-0 rounded-lg text-left motion-safe:animate-in motion-safe:fade-in'
          return count ? <Link className={style} key={name} href={'/explore?category='+encodeURIComponent(name)}>{contents}</Link> :
            <Dialog key={name}>
              <DialogTrigger className={style} aria-label={label+' category guide'}>{contents}</DialogTrigger>
              <DialogContent className="sm:max-w-md">
                <Icon aria-hidden className="size-7 text-teal"/>
                <DialogTitle>{name}</DialogTitle>
                <DialogDescription>{CATEGORY_BLURB[name]}.</DialogDescription>
                <div className="border-line border-y py-4 leading-6"><strong>Before you book</strong><p>{advice}</p></div>
                <p className="text-ink-muted">{counts.length ? 'No listings in this category yet.' : 'Check the catalogue for current availability.'}</p>
                <Link className={buttonVariants()} href="/explore">Explore all resources <ArrowRight /></Link>
              </DialogContent>
            </Dialog>
        })}
      </div>
      {other.length > 0 && <div className="mt-6 flex flex-wrap gap-3">{other.map(([name,n])=>
        <Link key={name} className={buttonVariants({variant:'outline',className:'h-auto min-h-10 max-w-full whitespace-normal wrap-anywhere'})} href={'/explore?category='+encodeURIComponent(name)}>{name} · {n}</Link>)}</div>}
    </section>
  )
}

const steps = [
  ['Find', 'Choose the right equipment', 'Search by institution or category. Check the specifications, training requirements and hourly rate before you book.'],
  ['Request', 'Choose your time', 'Sign in with an approved student account and select a time. If the slot is taken, check whether you can join the waiting list.'],
  ['Collect', 'Check the booking status', 'Some bookings need manager approval. When your approved session starts, open Collect & return and record the condition before use.'],
  ['Return', 'Complete your handover', 'Check the deadline in Collect & return. Bring the equipment back, record its condition and confirm the return.'],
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
