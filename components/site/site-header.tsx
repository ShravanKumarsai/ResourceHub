'use client'

import { RouteLink as Link } from '@/components/ui/route-link'
import { usePathname } from 'next/navigation'
import { Menu, ArrowUpRight, Languages, Feather } from 'lucide-react'
import { BrandLogo } from '@/components/brand-logo'
import { buttonVariants } from '@/components/ui/button'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { cn } from '@/lib/utils'

const NAV = [
  { href: '/explore', label: 'Explore' },
  { href: '/#how-it-works', label: 'How it works' },
  { href: '/#institutions', label: 'For institutions' },
  { href: '/lite', label: 'Low data' },
]

export function SiteHeader() {
  const pathname = usePathname()

  return (
    <header className="border-line sticky top-0 z-40 border-b bg-white">
      <div className="container-page flex h-16 lg:h-[76px] items-center justify-between gap-2">
        <BrandLogo />

        <nav aria-label="Primary" className="ml-8 hidden xl:ml-16 items-center gap-2 lg:flex">
          {NAV.map((item) => {
            const active = item.href === pathname
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-3 py-3 text-sm font-medium transition-colors',
                  active ? 'text-teal bg-teal-soft' : 'text-ink hover:text-teal hover:bg-canvas',
                )}
              >
                {item.href === '/lite' && <Feather size={15} aria-hidden />}{item.label}
              </Link>
            )
          })}
        </nav>

        <Link
          href="/hi" hrefLang="hi" lang="hi" prefetch={false}
          className="ml-auto inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold text-ink-muted hover:bg-surface lg:ml-auto lg:mr-2 lg:px-3"
        >
          <Languages aria-hidden className="hidden size-4 sm:block" />
          हिन्दी
        </Link>
        <div className="hidden items-center gap-2 border-l pl-2 lg:flex">
          <Link href="/login" className={buttonVariants({ variant: 'ghost' })}>
            Log in
          </Link>
          <Link href="/register" className={cn(buttonVariants({variant:'secondary'}), 'rounded-lg bg-navy px-5 text-white hover:bg-primary')}>
            Sign up <ArrowUpRight />
          </Link>
        </div>

        <Sheet>
          <SheetTrigger
            className={cn(buttonVariants({ variant: 'outline', size: 'icon' }), 'lg:hidden')}
            aria-label="Open navigation menu"
          >
            <Menu />
          </SheetTrigger>
          <SheetContent side="right" className="w-[300px] gap-0 overflow-y-auto p-0">
            <SheetHeader className="border-line border-b p-4">
              <SheetTitle className="text-navy">Menu</SheetTitle>
              <SheetDescription className="sr-only">Site navigation</SheetDescription>
            </SheetHeader>
            <nav aria-label="Mobile" className="flex flex-col p-3">
              {NAV.map((item) => (
                <SheetClose
                  key={item.href}
                  nativeButton={false}
                  render={
                    <Link
                      href={item.href}
                      className="text-ink hover:bg-canvas rounded-md px-3 py-3 text-[15px] font-medium"
                    />
                  }
                >
                  {item.label}
                </SheetClose>
              ))}
            </nav>
            <div className="border-line mt-2 flex flex-col gap-2 border-t p-4">
              <Link href="/login" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
                Log in
              </Link>
              <Link href="/register" className={buttonVariants({ size: 'lg' })}>
                Sign up <ArrowUpRight />
              </Link>
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  )
}
