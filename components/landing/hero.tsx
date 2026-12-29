import { RouteLink as Link } from '@/components/ui/route-link'
import { Suspense } from 'react'
import { ArrowUpRight, PlayCircle, MapPin, Clock3, Landmark } from 'lucide-react'
import { CategorySelector, Suggestions, spotlightResource } from './inventory'
import { HeroSearch } from './hero-search'
import { Walkthrough } from './walkthrough'
import { getLandingInventory } from '@/lib/resources/queries'
import { ResourceImage } from '@/components/resource/resource-image'
import { AvailabilityBadge } from '@/components/status-badge'
import { hasCampusName } from '@/lib/auth/campus'
import { formatPrice } from '@/lib/format'
import styles from './landing.module.css'

async function Spotlight() {
  const resources = (await getLandingInventory())?.resources
  const item = resources && spotlightResource(resources)
  if (!item) return <Walkthrough />
  const capacity = item.specs.find(s=>/capacity|seats|seating/i.test(s.label))
  return <article className={styles.spotlight}>
    <div className="relative aspect-[2/1] overflow-hidden bg-surface">
      <ResourceImage
        src={item.image}
        alt={item.name}
        sizes="(max-width: 639px) calc(100vw - 32px), (max-width: 760px) calc(100vw - 48px), (max-width: 1120px) calc(46vw - 34px), (max-width: 1279px) calc(48vw - 55px), 560px"
        priority
      />
      <div className="absolute top-3 left-3"><AvailabilityBadge availability={item.availability} underRepair={item.underRepair} className="shadow-sm" /></div>
    </div>
    <div className={styles.caption}>
      <div className="min-w-0">
        <p className={styles.categoryName}>{item.category}</p>
        <h2 className="mt-1 text-[26px] leading-tight font-semibold text-white sm:text-3xl">
          <Link href={'/resources/'+item.id} className={styles.spotLink}>
            {item.name}<span className="sr-only"> · View details and times</span>
            <span className={styles.spotArrow}><ArrowUpRight size={22} aria-hidden /></span>
          </Link>
        </h2>
      </div>
      <div className={styles.facts}>
        <span><MapPin aria-hidden />{item.location}</span>
        <span><Clock3 aria-hidden />{item.maxDurationHours} h max</span>
        <span>Base · {formatPrice(item.hourlyRate)}</span>
        {capacity && <span>{capacity.label} · {capacity.value}</span>}
      </div>
      {hasCampusName(item.institution) && <p className="flex items-center gap-2 text-sm text-white/85"><Landmark size={15} aria-hidden />{item.institution}</p>}
    </div>
  </article>
}

function SpotlightLoading() {
  return <div aria-hidden className="overflow-hidden rounded-2xl bg-surface">
    <div className="aspect-[2/1] bg-line motion-safe:animate-pulse motion-safe:[animation-iteration-count:2]" />
    <div className="h-36 min-[1121px]:h-40" />
  </div>
}

export async function SampleSection() {
  if (!(await getLandingInventory())?.resources.length) return null
  return <section className="border-y border-line bg-canvas"><div className="container-page grid items-center gap-8 py-12 md:grid-cols-2 lg:gap-20 lg:py-20">
    <div>
      <p className="eyebrow text-link">Booking recovery</p>
      <h2 className="mt-3 max-w-md text-[clamp(2rem,3vw,2.75rem)] leading-[1.1] font-semibold text-balance">When a repair changes your plans</h2>
      <p className="mt-4 max-w-md leading-7 text-ink-muted">See how students rank backup times and managers reopen a resource after inspection. Try each role with the same sample booking.</p>
    </div>
    <Walkthrough />
  </div></section>
}

export function Hero() {
  return (
    <section aria-labelledby="discovery" className={styles.hero}>
      <div className={`container-page ${styles.layout}`}>
        <div className={styles.copy}>
          <p className={styles.kicker}>Campus bookings</p>
          <h1 id="discovery" className={styles.headline}>Book spaces<br /><span>&amp;</span> equipment</h1>
          <p className={styles.intro}>Find a room, lab or tool on campus. Compare rates and request a time that works for you.</p>
          <HeroSearch
            categoryInput={<Suspense fallback={<span className={styles.category} aria-hidden />}><CategorySelector /></Suspense>}
            suggestions={<div className={styles.shortcuts}>
              <Suspense fallback={<span className="h-11 w-28" aria-hidden />}><Suggestions /></Suspense>
              <a href="#practice" className={styles.practice}><PlayCircle size={17} aria-hidden /> Try a sample booking</a>
            </div>}
          />
        </div>
        <div className={styles.frame}>
          <Suspense fallback={<SpotlightLoading />}><Spotlight /></Suspense>
        </div>
      </div>
    </section>
  )
}
