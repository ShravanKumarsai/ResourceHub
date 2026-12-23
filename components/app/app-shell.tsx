'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import {
  Bell,
  ChevronRight,
  Command,
  LayoutDashboard,

  Repeat,
  Search,
  UserRound,
} from 'lucide-react'

import { BrandLogo } from '@/components/brand-logo'
import { Avatar } from '@/components/app/avatar'
import { Command as Palette, CommandInput, CommandList, CommandItem } from '@/components/ui/command'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { LogoutButton, LogoutMenuItem } from '@/components/auth/logout-actions'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar'
import { NAV, ROLE_LABEL } from '@/lib/nav'
import type { AccountIdentity } from '@/lib/identity'
import type { Role } from '@/lib/types'
import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'

function isActive(pathname: string, href: string, all: string[]) {
  if (pathname === href) return true
  if (!pathname.startsWith(`${href}/`)) return false
  return !all.some((other) => other !== href && other.startsWith(`${href}/`) && pathname.startsWith(other))
}

function humanizeRouteSegment(segment: string) {
  try {
    return (
      decodeURIComponent(segment)
        .replace(/[-_]+/g, ' ')
        .replace(/[^a-zA-Z0-9 ]/g, '')
        .trim() || 'Details'
    )
  } catch {
    return 'Details'
  }
}

function BrandHeader() {
  const { state, isMobile } = useSidebar()
  const collapsed = !isMobile && state === 'collapsed'

  return (
    <div className="flex h-full items-center justify-between gap-2 text-sm">
      {!collapsed && <BrandLogo className="min-w-0" />}
      <SidebarTrigger className="hidden md:inline-flex" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} />
    </div>
  )
}

function SidebarNav({ role }: { role: Role }) {
  const pathname = usePathname()
  const { state, isMobile, setOpenMobile } = useSidebar()
  const collapsed = !isMobile && state === 'collapsed'
  const allHrefs = NAV[role].flatMap((group) => group.items.map((item) => item.href))

  return (
    <nav aria-label="Main" className="flex-1 overflow-y-auto px-1 py-4">
      {NAV[role].map((group) => (
        <div key={group.heading} className="mb-5 last:mb-0">
          {!collapsed && (
            <p className="text-ink-muted mb-2 px-3 text-[11px] font-semibold tracking-[0.08em] uppercase">
              {group.heading}
            </p>
          )}
          <ul className="space-y-1.5">
            {group.items.map((item) => {
              const active = isActive(pathname, item.href, allHrefs)
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    aria-label={item.label} title={collapsed ? item.label : undefined}
                    onClick={() => {
                      if (isMobile) setOpenMobile(false)
                    }}
                    className={cn(
                      'relative flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-all duration-200 focus-visible:ring-2 focus-visible:ring-teal focus-visible:outline-none',
                      collapsed ? 'justify-center px-0' : 'justify-start',
                      active
                        ? 'bg-teal-soft text-navy shadow-[inset_0_0_0_1px_rgba(22,125,141,0.08)]'
                        : 'text-ink-muted hover:bg-surface hover:text-navy',
                    )}
                  >
                    {active && (
                      <span className="bg-teal absolute top-2.5 bottom-2.5 left-1.5 w-[3px] rounded-full" aria-hidden="true" />
                    )}
                    <item.icon className={cn('size-[18px] shrink-0', active ? 'text-teal' : 'text-ink-muted')} aria-hidden="true" />
                    {!collapsed && <span>{item.label}</span>}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )
}

function Breadcrumbs({ role }: { role: Role }) {
  const pathname = usePathname()
  const segments = pathname.split('/').filter(Boolean).slice(1)
  const labels: Record<string, string> = {
    dashboard: role === 'student' ? 'Home' : 'Overview',
    notifications: 'Notifications',
    explore: 'Explore resources',
    bookings: 'My bookings',
    handover: role === 'owner' ? 'Handover' : 'Collect & return',
    incidents: role === 'owner' ? 'Incidents' : role === 'institution' ? 'Institution incidents' : 'Incident reports',
    settings: 'Booking rules',
    saved: 'Saved',
    activity: role === 'owner' ? 'Activity' : role === 'institution' ? 'Activity history' : 'Activity history',
    profile: 'Account',
    resources: role === 'owner' ? 'My Resources' : 'My resources',
    requests: role === 'owner' ? 'Booking Requests' : 'Booking requests',
    new: 'Add resource',
    edit: 'Edit',
  }
  const label = (seg: string, index: number) => {
    if (labels[seg]) return labels[seg]
    if (segments[index - 1] === 'resources') return 'Resource'
    if (/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(seg)) return 'Details'
    return humanizeRouteSegment(seg)
  }

  return (
    <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-sm md:flex">
      <span className="text-ink-muted">{ROLE_LABEL[role]}</span>
      {segments.map((seg, index) => (
        <span key={`${seg}-${index}`} className="flex min-w-0 items-center gap-1.5">
          <ChevronRight className="text-ink-muted size-3.5 shrink-0" aria-hidden="true" />
          <span
            className={cn('truncate', index === segments.length - 1 ? 'text-ink font-medium' : 'text-ink-muted')}
            aria-current={index === segments.length - 1 ? 'page' : undefined}
          >
            {label(seg, index)}
          </span>
        </span>
      ))}
    </nav>
  )
}

export function AppShell({
  role,
  userId,
  identity,
  children,
}: {
  role: Role
  userId: string
  identity: AccountIdentity
  children: React.ReactNode
}) {
  const [palette, setPalette] = useState(false)
  const [query, setQuery] = useState('')
  const router = useRouter()
  function navigate(href: string) {
    setPalette(false)
    setQuery('')
    router.push(href)
  }
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPalette(true)
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])
  const user = identity
  useEffect(() => {
    const workspace = { student: 'student', owner: 'resource_manager', institution: 'institution_admin' }[role]
    document.cookie = `rh_workspace=${userId}:${workspace}; Path=/auth/workspace; Max-Age=2592000; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`
  }, [role, userId])
  const [unreadCount, setUnreadCount] = useState(0)
  const [sidebarOpen, setSidebarOpen] = useState(true)

  useEffect(() => {
    const cookie = document.cookie
      .split('; ')
      .find((entry) => entry.startsWith('sidebar_state='))
    const open = cookie ? cookie.slice('sidebar_state='.length) !== 'false' : true

    setSidebarOpen(open)
    if (!cookie) {
      document.cookie = 'sidebar_state=true; path=/; max-age=604800; samesite=lax'
    }
  }, [])

  useEffect(() => {
    let active = true
    const supabase = createClient()

    async function loadUnreadCount() {
      const { count, error } = await supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('recipient_id', userId)
        .is('read_at', null)

      if (error) {
        console.error('Could not load unread notifications.', error)
        return
      }
      if (active) setUnreadCount(count ?? 0)
    }

    void loadUnreadCount()
    const refresh = () => void loadUnreadCount()
    window.addEventListener('focus', refresh)
    window.addEventListener('resourcehub:notifications-updated', refresh)
    const interval = window.setInterval(refresh, 60_000)
    return () => {
      active = false
      window.removeEventListener('focus', refresh)
      window.removeEventListener('resourcehub:notifications-updated', refresh)
      window.clearInterval(interval)
    }
  }, [userId])

  return (
    <SidebarProvider open={sidebarOpen} onOpenChange={setSidebarOpen} className="bg-canvas">
      <a className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-card focus:p-3" href="#main">
        Skip to main content
      </a>
      <Dialog open={palette} onOpenChange={open => { setPalette(open); if (!open) setQuery('') }}>
        <DialogContent className="sm:max-w-lg">
          <DialogTitle>Search workspace</DialogTitle>
          <Palette shouldFilter={false}>
            <CommandInput autoFocus value={query} onValueChange={setQuery} placeholder="Find pages or search equipment" />
            <CommandList>
              {NAV[role].flatMap(group => group.items)
                .filter(item => item.label.toLowerCase().includes(query.trim().toLowerCase()))
                .map(item => <CommandItem key={item.href} onSelect={() => navigate(item.href)}><item.icon />{item.label}</CommandItem>)}
              <CommandItem onSelect={() => navigate((role === 'student' ? '/student/explore' : '/explore') + '?q=' + encodeURIComponent(query.trim()))}>
                <Search /> Search equipment {query.trim()}
              </CommandItem>
            </CommandList>
          </Palette>
        </DialogContent>
      </Dialog>
      <Sidebar collapsible="icon" variant="sidebar" className="border-r border-line bg-white/90 backdrop-blur-xl">
        <SidebarHeader className="border-b border-line-muted h-16 px-3 py-0">
          <BrandHeader />
        </SidebarHeader>

        <SidebarContent className="px-2 py-3">
          <SidebarNav role={role} />
        </SidebarContent>

        <SidebarFooter className="border-t border-line-muted p-3 group-data-[collapsible=icon]:hidden">
          <div className="flex items-center gap-3 rounded-xl border border-line bg-surface/70 p-2">
            <Avatar initials={user.initials} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-navy">{user.name}</p>
              <p className="text-ink-muted truncate text-[11px]">{user.institutionName ?? ROLE_LABEL[role]}</p>
            </div>
          </div>
          <div className="mt-3">
            <LogoutButton />
          </div>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset className="min-w-0 bg-transparent">
          <header className="border-line sticky top-0 z-20 flex h-16 items-center gap-3 border-b bg-white/80 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
            <SidebarTrigger className="size-11 md:hidden" aria-label="Open navigation" />

            <div className="hidden items-center gap-2 rounded-full border border-line bg-surface/80 px-2.5 py-1.5 md:flex">
              <LayoutDashboard className="size-3.5 text-teal" aria-hidden="true" />
              <span className="text-[11px] font-semibold tracking-[0.08em] uppercase text-ink-muted">{ROLE_LABEL[role]}</span>
            </div>

            <Breadcrumbs role={role} />

            <div className="ml-auto flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" aria-label="Search workspace" onClick={() => setPalette(true)} className="gap-2 max-md:size-11 [&_span]:max-sm:hidden">
                <Search className="size-4" aria-hidden="true" />
                <span>Search</span>
                <span className="rounded border border-line bg-white/70 px-1 text-[10px] font-semibold text-ink-muted">⌘K</span>
              </Button>

              <Link
                href={`/${role}/notifications`}
                aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
                className="text-ink-muted hover:bg-surface hover:text-navy relative flex size-11 items-center justify-center rounded-md"
              >
                <Bell className="size-5" />
                {unreadCount > 0 && (
                  <span className="bg-teal absolute top-1.5 right-1.5 flex size-4 items-center justify-center rounded-full text-[10px] font-semibold text-white">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </Link>

              <DropdownMenu>
                <DropdownMenuTrigger aria-label="Account and workspaces" className="min-h-11 min-w-11 hover:bg-surface focus-visible:ring-teal flex items-center gap-2.5 rounded-md py-1 pr-2 pl-1 focus-visible:ring-2 focus-visible:outline-none">
                  <Avatar initials={user.initials} />
                  <span className="hidden max-w-44 text-left lg:block">
                    <span className="block truncate text-[13px] leading-4 font-semibold text-navy">{user.name}</span>
                    <span className="text-ink-muted block text-xs leading-4">{ROLE_LABEL[role]}</span>
                  </span>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="font-normal">
                      <span className="block text-sm font-semibold text-navy">{user.name}</span>
                      <span className="text-ink-muted block text-xs">{user.email}</span>
                      {user.institutionName ? (
                        <span className="text-ink-muted block text-xs">{user.institutionName}</span>
                      ) : null}
                    </DropdownMenuLabel>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem render={<Link href={`/${role}/profile`} className="flex items-center gap-2" />}>
                    <UserRound className="size-4" />
                    Profile
                  </DropdownMenuItem>
                  <DropdownMenuItem render={<Link href="/auth/workspace?choose=1" className="flex items-center gap-2" />}>
                    <Repeat className="size-4" />
                    Switch workspace
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => setPalette(true)} className="text-ink-muted">
                    <Command className="size-4" />
                    Command palette
                  </DropdownMenuItem>
                  <LogoutMenuItem />
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>

          <main id="main" tabIndex={-1} className={cn(
            'mx-auto w-full max-w-[1440px] scroll-mt-16 px-4 py-6 outline-none sm:px-6 sm:py-8 lg:px-8',
            role === 'student' && 'max-md:pb-[calc(6rem+env(safe-area-inset-bottom))] max-md:[&_:focus]:scroll-mb-28',
          )}>
            {role === 'student' && <StudentSubnav />}
            {children}
          </main>
          {role === 'student' && <StudentMobileNavigation />}
      </SidebarInset>
    </SidebarProvider>
  )
}

function StudentSubnav() {
  const pathname = usePathname()
  const [workspace, shortcuts] = NAV.student
  const tabs = [
    [workspace.items[2], shortcuts.items[0], shortcuts.items[1]],
    [workspace.items[4], shortcuts.items[2]],
  ].find(group => group.some(item => item.href === pathname))
  if (!tabs) return null
  return (
    <nav aria-label="Related pages" className="mb-5 flex flex-wrap gap-1 border-b border-line pb-2">
      {tabs.map(item => (
        <Link
          key={item.href} href={item.href} aria-current={pathname === item.href ? 'page' : undefined}
          className={cn(
            'inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-medium',
            pathname === item.href ? 'bg-teal-soft text-teal' : 'text-ink-muted hover:bg-surface',
          )}
        >
          {item.href === '/student/incidents' ? 'Incidents' : item.label}
        </Link>
      ))}
    </nav>
  )
}

function StudentMobileNavigation() {
  const segment = usePathname().split('/')[2]
  const active = ['handover', 'incidents'].includes(segment)
    ? 'bookings'
    : ['activity', 'notifications'].includes(segment) ? 'profile' : segment
  return (
    <nav
      aria-label="Student shortcuts"
      className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-line bg-card/95 px-1 pb-[env(safe-area-inset-bottom)] shadow-[0_-3px_20px_#06282009] backdrop-blur-lg md:hidden"
    >
      {NAV.student[0].items.map(({ href, icon: Icon, label }) => {
        const current = href === '/student/' + active
        return (
          <Link
            key={href} href={href} aria-current={current ? 'location' : undefined}
            className={cn(
              'flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl px-0.5 text-center text-[11px] font-medium focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal motion-safe:transition-colors',
              current ? 'font-semibold text-teal' : 'text-ink-muted',
            )}
          >
            <span className={cn('rounded-full px-3 py-1 motion-safe:transition-colors', current && 'bg-teal-soft')}>
              <Icon className="size-5" aria-hidden />
            </span>
            {label}
          </Link>
        )
      })}
    </nav>
  )
}
