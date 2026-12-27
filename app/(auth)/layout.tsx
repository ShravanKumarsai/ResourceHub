import Image from 'next/image'
import { RouteLink as Link } from '@/components/ui/route-link'
import { ArrowLeft } from 'lucide-react'
import { BrandLogo } from '@/components/brand-logo'

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-white">
      <header className="border-line border-b bg-card">
        <div className="container-page flex h-16 items-center justify-between">
          <BrandLogo />
          <Link href="/" className="text-ink-muted hover:text-navy flex items-center gap-1.5 text-sm font-medium transition-colors">
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">Back to</span> home
          </Link>
        </div>
      </header>
      <main id="main" className="container-page grid flex-1 items-start gap-10 py-4 sm:py-8 lg:grid-cols-2 lg:gap-16">
        <div className="flex min-w-0 justify-center lg:pl-8">{children}</div>
        <figure className="sticky top-8 hidden overflow-hidden rounded-2xl bg-navy text-white shadow-lg lg:block">
          <div className="relative h-[clamp(320px,55vh,630px)]">
            <Image fill alt="Researchers working in a shared robotics lab" src="/images/hero-lab.png"
              sizes="(min-width: 1024px) 46vw, 1px" className="object-cover" />
          </div>
          <figcaption className="flex items-center justify-between gap-3 p-5 text-sm">
            <span className="font-medium">Shared research facilities</span>
            <span className="font-mono text-xs text-white/80">India · IST</span>
          </figcaption>
        </figure>
      </main>
    </div>
  )
}
