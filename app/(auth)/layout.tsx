import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { BrandLogo } from '@/components/brand-logo'

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="border-line border-b bg-card">
        <div className="container-page flex h-16 items-center justify-between">
          <BrandLogo />
          <Link href="/" className="text-ink-muted hover:text-navy flex items-center gap-1.5 text-sm font-medium transition-colors">
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">Back to</span> home
          </Link>
        </div>
      </header>
      <main id="main" className="flex flex-1 items-start justify-center px-4 py-8 sm:py-14">{children}</main>
    </div>
  )
}
