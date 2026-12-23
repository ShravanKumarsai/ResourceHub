import Image from 'next/image'
import { RouteLink as Link } from '@/components/ui/route-link'
import { Suspense } from 'react'
import { ArrowDownRight, Plus } from 'lucide-react'
import { CategorySelector, Suggestions } from './inventory'
import { HeroSearch } from './hero-search'
import styles from './landing.module.css'

export function Hero() {
  return (
    <section aria-labelledby="discovery" className={styles.hero}>
      <div className={`container-page ${styles.layout}`}>
        <div className={styles.copy}>
          <p className={styles.kicker}>Shared equipment network</p>
          <h1 id="discovery" className={styles.headline}>Find and book<br />lab equipment<span>.</span></h1>
          <p className={styles.intro}>Search labs, workshops and specialist equipment across institutions. Choose a time and request access.</p>
          <HeroSearch
            categoryInput={<Suspense fallback={<span className={styles.category} aria-hidden />}><CategorySelector /></Suspense>}
            suggestions={<Suspense fallback={<div className={styles.examples} aria-hidden><span className="h-5" /></div>}><Suggestions /></Suspense>}
          />
        </div>
        <figure className={styles.figure}>
          <Plus className={styles.cross} aria-hidden />
          <Plus className={styles.cross} aria-hidden />
          <Image className={styles.arm} src="/images/arm.webp" alt="Industrial robot with a two-finger gripper" fill sizes="(max-width: 700px) 88vw, (min-width: 1280px) 540px, 46vw" preload />
          <figcaption>
            <Link href="#categories" className={styles.caption}>
              <ArrowDownRight size={17} aria-hidden />
              <span>Fig. 01<br /><strong>Robotic arm</strong></span>
            </Link>
          </figcaption>
        </figure>
      </div>
    </section>
  )
}
