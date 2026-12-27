import { RouteLink as Link } from '@/components/ui/route-link'
import { Suspense } from 'react'
import { ArrowUpRight, PlayCircle } from 'lucide-react'
import { CategorySelector, Suggestions } from './inventory'
import { HeroSearch } from './hero-search'
import { Walkthrough } from './walkthrough'
import { getLandingInventory } from '@/lib/resources/queries'
import { ResourceImage } from '@/components/resource/resource-image'
import { AvailabilityBadge } from '@/components/status-badge'
import { formatPrice } from '@/lib/format'
import styles from './landing.module.css'

async function Spotlight() {
  const resources = (await getLandingInventory())?.resources
  const item = resources?.find(r=>r.availability!=='unavailable') ?? resources?.[0]
  if (!item) return <Walkthrough />
  const capacity = item.specs.find(s=>/capacity|seats|seating/i.test(s.label))
  return <article className="overflow-hidden rounded-2xl border border-line bg-white shadow-sm">
    <div className="relative aspect-[2/1] bg-surface">
      <ResourceImage src={item.image} alt={item.name} sizes="(max-width: 760px) 95vw, 46vw" priority />
      <div className="absolute top-3 left-3"><AvailabilityBadge availability={item.availability} underRepair={item.underRepair} className="bg-white" /></div>
    </div>
    <div className="space-y-2 p-5 wrap-anywhere">
      <p className="eyebrow">{item.category} · {item.location}</p>
      <h2 className="text-2xl font-semibold">{item.name}</h2>
      <p className="text-sm text-ink-muted">{item.institution} · {formatPrice(item.hourlyRate)}{capacity && ' · '+capacity.label+' '+capacity.value}</p>
      <p className="line-clamp-2 text-sm leading-6">{item.eligibility.join(' · ') || item.description}</p>
      <Link href={'/resources/'+item.id} className="inline-flex min-h-11 items-center gap-2 font-semibold text-teal hover:underline">View details and times <ArrowUpRight size={18} aria-hidden /></Link>
    </div>
  </article>
}

export async function SampleSection() {
  if (!(await getLandingInventory())?.resources.length) return null
  return <div className="container-page grid items-center gap-6 py-12 md:grid-cols-2">
    <div>
      <p className="eyebrow">Booking recovery</p>
      <h2 className="mt-2 text-3xl font-semibold">When a repair changes your plans</h2>
      <p className="mt-4 max-w-md leading-7 text-ink-muted">See how students rank backup times and managers reopen a resource after inspection. Try each role with the same sample booking.</p>
    </div>
    <Walkthrough />
  </div>
}

export function Hero() {
  return (
    <section aria-labelledby="discovery" className={styles.hero}>
      <div className={`container-page ${styles.layout}`}>
        <div className={styles.copy}>
          <p className={styles.kicker}>Campus resource network</p>
          <h1 id="discovery" className={styles.headline}>Book spaces<br />& equipment<span>.</span></h1>
          <p className={styles.intro}>Find a room, lab or tool. Check the rules and rates, then sign in to see the schedule and request a time.</p>
          <HeroSearch
            categoryInput={<Suspense fallback={<span className={styles.category} aria-hidden />}><CategorySelector /></Suspense>}
            suggestions={<Suspense fallback={<div className={styles.examples} aria-hidden><span className="h-5" /></div>}><Suggestions /></Suspense>}
          />
          <a href="#practice" className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-teal hover:underline"><PlayCircle size={18} aria-hidden /> Try a sample booking</a>
        </div>
        <div className="min-w-0 lg:pl-7">
          <Suspense fallback={<div aria-hidden className="min-h-96 rounded-xl bg-surface motion-safe:animate-pulse" />}><Spotlight /></Suspense>
        </div>
      </div>
    </section>
  )
}
