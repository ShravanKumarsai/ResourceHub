import { readingPreferences } from '@/lib/pwa/preferences'
import Image from 'next/image'
import { RouteLink as Link } from '@/components/ui/route-link'
import { ArrowLeft, Landmark } from 'lucide-react'
import { BrandLogo } from '@/components/brand-logo'

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const { data } = await readingPreferences()
  return (
    <div className="flex min-h-dvh flex-col bg-white sm:bg-canvas">
      <header className="bg-navy text-white [&_:focus-visible]:outline-action">
        <div className="container-page flex h-16 items-center justify-between gap-2 lg:h-[72px]">
          <BrandLogo light />
          <Link href="/" className="group flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-white/90 transition-colors hover:bg-white/10 hover:text-white">
            <ArrowLeft className="size-4 text-emphasis motion-safe:transition-transform motion-safe:group-hover:-translate-x-1" aria-hidden />
            Home
          </Link>
        </div>
      </header>
      <main id="main" className="container-page grid flex-1 items-start gap-10 py-7 sm:py-10 lg:grid-cols-2 lg:has-[div:only-child]:grid-cols-1 lg:gap-12">
        <div className="mx-auto w-full min-w-0 max-w-xl wrap-anywhere sm:rounded-2xl sm:border sm:border-line sm:bg-card sm:p-8 sm:shadow-sm [&_h1]:text-balance [&_h1]:tracking-[-.05em] [&_h1]:before:mb-4 [&_h1]:before:block [&_h1]:before:h-1 [&_h1]:before:w-9 [&_h1]:before:rounded-full [&_h1]:before:bg-action">
          {children}
        </div>
        {!data && <figure className="sticky top-8 hidden overflow-hidden rounded-2xl bg-navy text-white shadow-lg lg:block">
          <div className="relative h-[clamp(320px,55vh,630px)]">
            <Image fill alt="Researchers working in a shared robotics lab" src="/images/hero-lab.png"
              sizes="(min-width: 1024px) 46vw, 1px" className="object-cover" />
          </div>
          <figcaption className="flex items-center justify-between gap-3 p-5 text-sm">
            <span className="flex items-center gap-2 font-medium">
              <Landmark className="size-4 text-emphasis" aria-hidden />
              Shared research facilities
            </span>
            <span className="font-mono text-xs text-emphasis">India · IST</span>
          </figcaption>
        </figure>}
      </main>
    </div>
  )
}
