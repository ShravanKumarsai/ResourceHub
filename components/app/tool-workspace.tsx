import type { ReactNode } from 'react'
import { BrandLogo } from '@/components/brand-logo'
import { RouteLink as Link } from '@/components/ui/route-link'
import { LayoutGrid } from 'lucide-react'

export function ToolWorkspace({ area, links, children }: { area: string; links: ReactNode; children: ReactNode }) {
  return <div className="min-h-screen bg-canvas">
    <a href="#main" className="sr-only bg-white p-3 focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50">Skip to main content</a>
    <header className="bg-[#242424] text-white [&_:focus-visible]:outline-emphasis">
      <div className="container-page flex min-h-16 flex-wrap items-center gap-x-5 py-2">
        <BrandLogo light className="text-sm sm:text-base" />
        <span className="hidden border-l border-white/25 pl-5 text-sm text-white/80 md:block">{area}</span>
        <Link href="/auth/status" className="ml-auto inline-flex min-h-11 items-center gap-2 rounded-lg px-1 text-sm font-medium hover:text-emphasis sm:px-3">
          <LayoutGrid aria-hidden className="size-4 text-emphasis" />Workspaces
        </Link>
      </div>
    </header>
    <nav aria-label={area} className="border-b border-line bg-white">
      <div className="container-page flex flex-wrap gap-x-5 text-sm font-medium sm:gap-x-7 [&_a]:inline-flex [&_a]:min-h-12 [&_a]:items-center [&_a]:gap-2 [&_a]:border-b-2 [&_a]:border-transparent [&_a]:transition-colors [&_a:hover]:text-link [&_a[aria-current]]:border-action [&_a[aria-current]]:text-link">
        {links}
      </div>
    </nav>
    <main id="main" className="container-page space-y-6 pt-6 pb-14 wrap-anywhere sm:pt-9">
      {children}
    </main>
  </div>
}

export function JumpLinks({ sections }: { sections: Record<string, string> }) {
  return <nav aria-label="On this page" className="flex flex-wrap gap-x-5 border-y border-line py-1 text-sm font-medium lg:hidden">
    {Object.entries(sections).map(([id, title]) =>
      <a key={id} href={'#' + id} className="inline-flex min-h-11 items-center text-link underline-offset-4 hover:underline">{title}</a>
    )}
  </nav>
}
