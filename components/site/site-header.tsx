'use client'

import { RouteLink as Link } from '@/components/ui/route-link'
import { useState } from 'react'
import { usePathname } from 'next/navigation'
import { Menu, ArrowUpRight, Languages, Feather } from 'lucide-react'
import { BrandLogo } from '@/components/brand-logo'
import { buttonVariants } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { cn } from '@/lib/utils'

const NAV = [
  { href: '/explore', label: 'Explore' },
  { href: '/discover', label: 'Discover' },
  { href: '/universities', label: 'Universities' },
  { href: '/#how-it-works', label: 'How it works' },
  { href: '/#institutions', label: 'For institutions' },
  { href: '/lite', label: 'Low data' },
]

// On the landing page, let the browser jump to a section without a route fetch.
function destination(pathname: string, href: string) {
  return pathname === '/' && href.startsWith('/#')
    ? { Anchor: 'a' as const, href: href.slice(1) }
    : { Anchor: Link, href }
}

export function SiteHeader() {
  const pathname = usePathname()
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <header className="sticky top-0 z-40 bg-[#242424] text-white [&_:focus-visible]:outline-action">
      <div className="container-page flex h-16 lg:h-[72px] items-center justify-between gap-2">
        <BrandLogo light className="min-h-11" />

        <nav aria-label="Primary" className="hidden items-center gap-0 lg:flex xl:ml-12 xl:gap-2">
          {NAV.map((item) => {
            const active = item.href === pathname
            const { Anchor, href } = destination(pathname, item.href)
            return (
              <Anchor
                key={item.href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-3 text-sm font-medium transition-colors xl:px-3',
                  item.href === '/#how-it-works' && 'max-xl:hidden',
                  active ? 'bg-white/10 text-emphasis' : 'text-white/90 hover:text-white hover:bg-white/10',
                )}
              >
                {item.href === '/lite' && <Feather size={15} aria-hidden />}{item.label}
              </Anchor>
            )
          })}
        </nav>

        <Link
          href="/hi" hrefLang="hi" lang="hi" prefetch={false}
          className="ml-auto inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold text-white/85 hover:bg-white/10 lg:ml-auto lg:mr-2 lg:px-3"
        >
          <Languages aria-hidden className="hidden size-4 sm:block" />
          हिन्दी
        </Link>
        <div className="hidden items-center gap-2 border-l border-white/20 pl-2 lg:flex">
          <Link href="/login" className={cn(buttonVariants({ variant: 'ghost' }), 'text-white hover:bg-white/10')}>
            Log in
          </Link>
          <Link href="/register" className={cn(buttonVariants(), 'px-5')}>
            Sign up <ArrowUpRight />
          </Link>
        </div>

        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetTrigger
            className={cn(buttonVariants({ variant: 'outline', size: 'icon' }), 'border-white/30 bg-transparent text-white hover:bg-white/10 lg:hidden')}
            aria-label="Open navigation menu"
          >
            <Menu />
          </SheetTrigger>
          <SheetContent side="right" className="data-[side=right]:w-[min(21rem,92vw)] gap-0 overflow-y-auto border-sidebar-border bg-navy p-0 pb-[env(safe-area-inset-bottom)] text-white [&_:focus-visible]:outline-action [&>button]:text-white [&>button:hover]:bg-white/10">
            <SheetHeader className="min-h-16 justify-center border-b border-sidebar-border px-6">
              <SheetTitle className="text-white">Menu</SheetTitle>
              <SheetDescription className="sr-only">Site navigation</SheetDescription>
            </SheetHeader>
            <nav aria-label="Mobile" className="flex flex-col gap-1 p-3">
              {NAV.map((item) => {
                const { Anchor, href } = destination(pathname, item.href)
                return (
                  <Anchor
                    key={item.href}
                    href={href}
                    onClick={() => setMenuOpen(false)}
                    aria-current={item.href === pathname ? 'page' : undefined}
                    className="flex min-h-12 items-center rounded-lg px-3 py-3 text-[15px] font-medium text-white/90 hover:bg-white/10 active:bg-white/15 aria-[current=page]:bg-action aria-[current=page]:text-ink motion-safe:transition-colors"
                  >
                    {item.label}
                  </Anchor>
                )
              })}
            </nav>
            <div className="mt-2 flex flex-col gap-3 border-t border-sidebar-border p-4">
              <Link onClick={() => setMenuOpen(false)} href="/login" className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'border-white/30 bg-transparent text-white hover:bg-white/10')}>
                Log in
              </Link>
              <Link onClick={() => setMenuOpen(false)} href="/register" className={buttonVariants({ size: 'lg' })}>
                Sign up <ArrowUpRight />
              </Link>
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  )
}
