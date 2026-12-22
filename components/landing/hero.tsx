import Image from 'next/image'
import Link from 'next/link'
import { ArrowUpRight, ScanLine } from 'lucide-react'
import { HeroSearch } from './hero-search'
import styles from './landing.module.css'

export function Hero() {
  return (
    <section aria-labelledby="discovery" className={styles.hero}>
      <Image
        src="/images/microscopy.png"
        alt=""
        fill
        sizes="100vw"
        className={styles.lens}
        preload
      />
      <div className={styles.shade} />
      <div className="container-page relative">
        <div className={styles.copy}>
          <p className={styles.kicker}>
            <span aria-hidden /> University resource network
          </p>
          <h1 id="discovery" className={styles.headline}>
            Find and book<br />lab <em>equipment.</em>
          </h1>
          <p className="mt-5 max-w-[480px] text-[16px] leading-[1.55] text-pretty text-white/80 sm:text-[18px]">
            Explore specialist equipment, workshops and lab spaces shared by universities and research institutions.
          </p>
          <HeroSearch />
        </div>
        <Link className={styles.spotlight} href="/explore?q=microscope">
          <ScanLine size={17} aria-hidden />
          Optical microscope
          <ArrowUpRight size={15} aria-hidden />
        </Link>
      </div>
    </section>
  )
}
