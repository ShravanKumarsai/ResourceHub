'use client'

import { RouteLink as Link } from '@/components/ui/route-link'
import { usePathname } from 'next/navigation'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Rows3,
  Bell,
  ChevronRight,
  Command,
  Repeat,
  Search,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react'

import { BrandLogo, LogoMark } from '@/components/brand-logo'
import { Avatar } from '@/components/app/avatar'
import { ConnectionStatus } from './connection-status'
import WorkspaceSearch from './workspace-search'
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
import { MOBILE_NAV, NAV, ROLE_LABEL, relatedStudentPages } from '@/lib/nav'
import type { AccountIdentity } from '@/lib/identity'
import type { NavigationRole as Role } from '@/lib/nav'
import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'

function isActive(pathname: string, href: string, all: string[]) {
  if (pathname === href) return true
  if (href === '/institution') return false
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

function home(role: Role) {
  return role === 'personal' ? '/access' : `/${role}/dashboard`
}

function MobileMenuButton() {
  const { isMobile, openMobile } = useSidebar()
  // The server renders the desktop sidebar first. Only enable this button when
  // the drawer is mounted so an early tap cannot collapse the desktop sidebar.
  return <SidebarTrigger className="size-11 md:hidden" aria-label="Open navigation"
    aria-expanded={openMobile} aria-haspopup="dialog" disabled={!isMobile} />
}

function BrandHeader({ role }: { role: Role }) {
  const { state, isMobile } = useSidebar()
  const collapsed = !isMobile && state === 'collapsed'

  return (
    <div className="flex h-full items-center justify-between gap-2 text-sm">
      {!collapsed && <BrandLogo href={home(role)} light className="min-w-0" />}
      <SidebarTrigger className="text-white hover:bg-white/10 focus-visible:ring-emphasis focus-visible:ring-offset-navy" aria-label={isMobile ? 'Close navigation' : collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>{isMobile ? <X aria-hidden /> : null}</SidebarTrigger>
    </div>
  )
}

function SidebarNav({ role }: { role: Role }) {
  const pathname = usePathname()
  const { state, isMobile, setOpenMobile } = useSidebar()
  const collapsed = !isMobile && state === 'collapsed'
  const [folded, setFolded] = useState<Record<string, boolean>>({})
  const [counts,setCounts] = useState<Record<string,number>>({})
  useEffect(()=>{
    if (role!=='student') return
    const controller = new AbortController()
    let timer:number
    const schedule = ()=>{
      clearTimeout(timer)
      timer = window.setTimeout(()=>{
      void createClient().rpc('campus_access',{p_action:'reminder_counts',p_data:{}}).abortSignal(controller.signal)
        .then(({data,error})=>{ if (!controller.signal.aborted && data && !error) setCounts(data as Record<string,number>) })
      },350)
    }
    schedule()
    window.addEventListener('resourcehub:incoming',schedule)
    return ()=>{clearTimeout(timer);controller.abort();window.removeEventListener('resourcehub:incoming',schedule)}
  },[role,pathname])
  const storage = 'rh-folds-' + role
  useLayoutEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storage) || '{}')
      if (saved && typeof saved === 'object') setFolded(saved)
    } catch { /* Storage disabled. */ }
  }, [storage])
  const nav = useRef<HTMLElement>(null)
  // Reveal the active link before paint without moving a target under someone’s pointer.
  useLayoutEffect(() => {
    const menu = nav.current
    const active = menu?.querySelector<HTMLElement>('[aria-current="page"]')
    if (menu && active && !menu.matches(':hover, :focus-within')) {
      const offset = active.getBoundingClientRect().top - menu.getBoundingClientRect().top
      if (offset < 0 || offset + active.offsetHeight > menu.clientHeight) {
        menu.scrollTop += offset - menu.clientHeight / 2
      }
    }
  }, [pathname, isMobile, collapsed])
  const allHrefs = NAV[role].flatMap((group) => group.items.map((item) => item.href))

  return (
    <nav ref={nav} aria-label="Main" className="flex-1 overflow-y-auto px-1 py-1">
      {NAV[role].map((group) => {
        const current = group.items.some(item => isActive(pathname, item.href, allHrefs))
        const open = collapsed || current || !(folded[group.heading] ?? ((group.heading === 'Preferences' || group.heading === 'Account' || (group.heading === 'Research & access' && role !== 'student')) && !current))
        return (
        <div key={group.heading} className="mb-2 last:mb-0">
          {!collapsed && (
            <button type="button" aria-expanded={open}
              disabled={current}
              onClick={() => {
                const updated = {...folded, [group.heading]: open}
                setFolded(updated)
                try { localStorage.setItem(storage,JSON.stringify(updated)) } catch { /* In-memory only. */ }
              }}
              className="flex w-full min-h-10 items-center justify-between rounded-lg px-3 text-[11px] font-semibold tracking-[0.11em] text-white/75 uppercase hover:bg-white/5 hover:text-white focus-visible:outline-white">
              {group.heading}
              <ChevronRight aria-hidden className={cn('size-4 motion-safe:transition-transform motion-safe:duration-150',open && 'rotate-90')} />
            </button>
          )}
          <ul hidden={!open} className="space-y-0.5">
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
                      'workspace-destination relative flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white focus-visible:outline-none',
                      collapsed ? 'justify-center px-0' : 'justify-start',
                      active
                        ? 'bg-sidebar-primary text-sidebar-primary-foreground font-semibold'
                        : 'text-white/80 hover:bg-sidebar-accent hover:text-white',
                    )}
                  >
                    <item.icon className="size-[18px] shrink-0" aria-hidden="true" />
                    {!collapsed && <span>{item.label}</span>}
                    {!collapsed && counts[item.href]>0 && <span className="ml-auto rounded-md bg-action px-2 text-xs font-bold text-ink" title="Needs attention">{counts[item.href]}</span>}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      )})}
    </nav>
  )
}

function Breadcrumbs({ role }: { role: Role }) {
  const pathname = usePathname()
  const parts = pathname.split('/').filter(Boolean)
  const nested = parts[0] === role
  const segments = nested ? parts.slice(1) : parts
  const labels: Record<string, string> = {
    ...Object.fromEntries(NAV[role].flatMap(group => group.items)
      .filter(item => item.href.split('/').length === 2)
      .map(item => [item.href.slice(1), item.label])),
    supervisor: 'Faculty supervision',
    reviews: 'Department reviews',
    operator: 'Network administration',
    dashboard: role === 'student' ? 'Home' : 'Overview',
    notifications: 'Notifications',
    explore: 'Explore resources',
    bookings: 'My bookings',
    handover: role === 'owner' ? 'Handover' : 'Collect & return',
    incidents: role === 'owner' ? 'Incidents' : role === 'institution' ? 'Institution incidents' : 'Incident reports',
    pilot: 'Campus readiness',
    lab: role === 'owner' ? 'Lab operations' : 'Calibration',
    reports: 'Reports',
    settings: 'Booking rules',
    saved: 'Saved',
    activity: role === 'owner' ? 'Activity' : role === 'institution' ? 'Activity history' : 'Activity history',
    profile: 'Account',
    resources: !nested ? 'Equipment' : role === 'owner' ? 'My Resources' : 'My resources',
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

function NotificationsLink({ role, userId }: { role: Role; userId: string }) {
  const [unreadCount, setUnreadCount] = useState(0)
  useEffect(() => {
    let active = true
    const supabase = createClient()

    let inFlight = false
    let reload = false
    async function loadUnreadCount() {
      if (!active || document.visibilityState === 'hidden') return
      if (inFlight) { reload = true; return }
      inFlight = true
      const { count, error } = await supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('recipient_id', userId)
        .is('read_at', null)

      inFlight = false
      if (reload) {
        reload = false
        void loadUnreadCount()
        return
      }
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
    // Subscribe only to inserts for this account. Never replace an open form.
    // Fallback polling also covers deployments without a Realtime service.
    let live = false
    const channel = process.env.NEXT_PUBLIC_RESOURCEHUB_LIVE_NOTIFICATIONS==='true' ?
      supabase.channel('inbox-'+userId).on('postgres_changes',{
        event:'INSERT',schema:'public',table:'notifications',filter:'recipient_id=eq.'+userId,
      },()=>{
        if (!active || document.hidden) return
        refresh()
        window.dispatchEvent(new Event('resourcehub:incoming'))
      }).subscribe(status=>{live=status==='SUBSCRIBED'}) : null
    const interval = window.setInterval(()=>{if (!live) refresh()}, 60_000)
    return () => {
      active = false
      window.removeEventListener('focus', refresh)
      window.removeEventListener('resourcehub:notifications-updated', refresh)
      window.clearInterval(interval)
      if (channel) void supabase.removeChannel(channel)
    }
  }, [userId])

  return (
    <Link
      href={`/${role}/notifications`}
      aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
      className="text-ink-muted hover:bg-surface hover:text-navy relative flex size-11 items-center justify-center rounded-md"
    >
      <Bell className="size-5" />
      {unreadCount > 0 && (
        <span className="bg-action absolute top-1 right-0 flex min-w-4 h-4 px-1 items-center justify-center rounded-full text-[10px] font-bold text-ink motion-safe:animate-in motion-safe:zoom-in-75">
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </Link>
  )
}

export function AppShell({
  role,
  userId,
  identity,
  initialSidebarOpen,
  children,
}: {
  role: Role
  userId: string
  initialSidebarOpen: boolean
  identity: AccountIdentity
  children: React.ReactNode
}) {
  const [compact,setCompact] = useState(false)
  useLayoutEffect(()=>{
    try { setCompact(localStorage.getItem('rh-density')==='compact') } catch { /* Use comfortable spacing. */ }
  },[])
  const [palette, setPalette] = useState(false)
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
    if (role === 'personal') return
    // A display preference only. The server rechecks current grants on shared pages.
    document.cookie = `rh_navigation=${role}; Path=/; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`
    const workspace = { student: 'student', owner: 'resource_manager', institution: 'institution_admin' }[role]
    document.cookie = `rh_workspace=${userId}:${workspace}; Path=/auth/workspace; Max-Age=2592000; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`
  }, [role, userId])
  return (
    <SidebarProvider defaultOpen={initialSidebarOpen} className={compact ? "bg-canvas rh-compact" : "bg-canvas"}>
      <a className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-card focus:p-3" href="#main">
        Skip to main content
      </a>
      <Dialog open={palette} onOpenChange={setPalette}>
        <DialogContent className="top-[max(1rem,8dvh)] max-h-[84dvh] translate-y-0 gap-2 sm:max-w-lg">
          <DialogTitle className="flex min-h-9 items-center pr-10">Search workspace</DialogTitle>
          {palette && <WorkspaceSearch role={role} close={() => setPalette(false)} />}
        </DialogContent>
      </Dialog>
      <Sidebar collapsible="icon" variant="sidebar" className="border-r border-sidebar-border bg-sidebar">
        <SidebarHeader className="border-b border-sidebar-border h-16 px-3 py-0">
          <BrandHeader role={role} />
        </SidebarHeader>

        <SidebarContent className="px-2 py-3">
          <SidebarNav role={role} />
        </SidebarContent>

        <SidebarFooter className="border-t border-sidebar-border p-3 group-data-[collapsible=icon]:hidden [&_button]:w-full [&_button]:border-white/20 [&_button]:bg-transparent [&_button]:text-white [&_button:hover]:bg-white/10">
          <div className="flex items-center gap-3 rounded-xl p-1">
            <Avatar initials={user.initials} className="bg-action text-ink" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-white">{user.name}</p>
              <p className="text-white/70 truncate text-xs">{user.institutionName ?? ROLE_LABEL[role]}</p>
            </div>
          </div>
          <div className="mt-3">
            <LogoutButton />
          </div>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset className="min-w-0 bg-transparent">
          <header className="workspace-bar sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-line bg-white px-4 sm:gap-3 sm:px-6 lg:px-8">
            <MobileMenuButton />
            <Link href={home(role)} aria-label="ResourceHub dashboard" className="grid size-11 place-items-center md:hidden">
              <LogoMark className="size-8" />
            </Link>

            <Breadcrumbs role={role} />
            <span className="text-ink-muted hidden whitespace-nowrap border-l border-line pl-3 font-mono text-xs xl:inline">India · IST</span>

            <div className="ml-auto flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" aria-label="Search workspace" onClick={() => setPalette(true)} className="gap-2 max-md:size-11 [&_span]:max-md:hidden">
                <Search className="size-4" aria-hidden="true" />
                <span>Search</span>
                <span className="rounded border border-line bg-white/70 px-1 text-[10px] font-semibold text-ink-muted">⌘K</span>
              </Button>

              {role !== 'personal' && <NotificationsLink role={role} userId={userId} />}

              <DropdownMenu>
                <DropdownMenuTrigger aria-label="Account and workspaces" className="min-h-11 min-w-11 hover:bg-surface focus-visible:ring-teal flex items-center gap-2.5 rounded-md py-1 pr-2 pl-1 focus-visible:ring-2 focus-visible:outline-none">
                  <Avatar initials={user.initials} />
                  <span className="hidden max-w-44 text-left lg:block">
                    <span className="block truncate text-[13px] leading-4 font-semibold text-navy">{user.name}</span>
                    <span className="text-ink-muted block text-xs leading-4">{ROLE_LABEL[role]}</span>
                  </span>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64 wrap-anywhere">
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
                  {role !== 'personal' && <DropdownMenuItem render={<Link href={`/${role}/profile`} className="flex items-center gap-2" />}>
                    <UserRound className="size-4" />
                    Profile
                  </DropdownMenuItem>}
                  <DropdownMenuItem render={<Link href="/security" className="flex items-center gap-2" />}>
                    <ShieldCheck className="size-4" />
                    Security &amp; privacy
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
                  <DropdownMenuItem onClick={()=>{
                    setCompact(!compact)
                    try {localStorage.setItem('rh-density',compact?'comfortable':'compact')} catch { /* Session only. */ }
                  }}><Rows3 aria-hidden size={16}/>{compact?'Use comfortable spacing':'Use compact spacing'}</DropdownMenuItem>
                  <LogoutMenuItem />
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>

          <main id="main" tabIndex={-1} className={cn(
            'mx-auto w-full max-w-[1440px] scroll-mt-16 px-4 py-4 outline-none sm:px-6 sm:py-6 lg:py-8 lg:px-8',
            'max-md:pb-[calc(6rem+env(safe-area-inset-bottom))] max-md:[&_:focus]:scroll-mb-28',
          )}>
            <ConnectionStatus/>
            {role === 'student' && <StudentSubnav />}
            {children}
          </main>
          <MobileNavigation role={role} />
      </SidebarInset>
    </SidebarProvider>
  )
}

// Group related destinations by route, independent of sidebar section order.
const studentDestinations = NAV.student.flatMap(group => group.items).concat(relatedStudentPages)
const studentTabs = [
  ['/student/bookings', '/student/handover', '/student/incidents'],
  ['/student/profile', '/student/activity'],
].map(routes => studentDestinations.filter(item => routes.includes(item.href)))

function StudentSubnav() {
  const pathname = usePathname()
  const tabs = studentTabs.find(group => group.some(item => item.href === pathname))
  if (!tabs) return null
  return (
    <nav aria-label="Related pages" className="mb-5 flex flex-wrap gap-1 border-b border-line pb-2">
      {tabs.map(item => (
        <Link
          key={item.href} href={item.href} aria-current={pathname === item.href ? 'page' : undefined}
          className={cn(
            'inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium transition-colors',
            pathname === item.href ? 'bg-navy text-white' : 'text-ink-muted hover:bg-surface',
          )}
        >
          {item.href === '/student/incidents' ? 'Incidents' : item.label}
        </Link>
      ))}
    </nav>
  )
}

function MobileNavigation({ role }: { role: Role }) {
  const pathname = usePathname()
  const items = MOBILE_NAV[role]
  const section = role === 'student' && ['/student/handover', '/student/incidents'].includes(pathname)
    ? '/student/bookings'
    : pathname
  const current = items.findIndex(({ href }) =>
    section === href || (href !== '/institution' && section.startsWith(href + '/')),
  )
  return (
    <nav
      aria-label={role === 'student' ? 'Student shortcuts' : 'Workspace shortcuts'}
      className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-sidebar-border bg-sidebar pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {current >= 0 && (
        <span
          aria-hidden
          className="pointer-events-none absolute top-0 left-0 grid w-1/5 place-items-center motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out"
          style={{ transform: `translateX(${current * 100}%)` }}
        >
          <span className="h-0.5 w-8 rounded-full bg-action" />
        </span>
      )}
      {items.map(({ href, icon: Icon, label }, index) => (
        <Link
          key={href} href={href}
          onNavigate={event => {
            // A second tap on the current tab returns to the top locally.
            // A filtered route, hash or nested detail still navigates normally.
            if (location.pathname === href && !location.search && !location.hash) {
              event.preventDefault()
              window.scrollTo({ top: 0 })
            }
          }}
          aria-current={current === index ? 'location' : undefined}
          className="group flex min-h-[60px] flex-col items-center justify-center gap-1 rounded-lg px-0.5 text-center text-[11px] font-medium text-white/75 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emphasis active:bg-sidebar-accent aria-[current=location]:text-white motion-safe:transition-colors"
        >
          <Icon aria-hidden className="size-5 group-aria-[current=location]:text-action motion-safe:transition-[color,scale] motion-safe:group-active:scale-90" />
          {label}
        </Link>
      ))}
    </nav>
  )
}
