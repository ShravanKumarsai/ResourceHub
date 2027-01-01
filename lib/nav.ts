import {
  Ellipsis,
  Activity,
  BookOpenCheck,
  ShieldCheck,
  Compass,
  ArrowLeftRight,
  Bookmark,
  Building2,
  ChartColumn,
  CalendarCheck,
  ClipboardList,
  FlaskConical,
  LifeBuoy,
  LayoutDashboard,
  PlusCircle,
  Search,
  ShieldAlert,
  Settings2,
  UserRound,
  UsersRound,
  type LucideIcon,
} from 'lucide-react'
import type { Role } from './types'

export interface NavItem {
  href: string
  label: string
  icon: LucideIcon
}

export interface NavGroup {
  heading: string
  items: NavItem[]
}

export type NavigationRole = Role | 'personal'

const research: NavItem[] = [
  { href: '/universities', label: 'Universities', icon: Building2 },
  { href: '/access', label: 'My applications', icon: ClipboardList },
  { href: '/projects', label: 'Research projects', icon: FlaskConical },
  { href: '/training', label: 'Training passport', icon: BookOpenCheck },
  { href: '/discover', label: 'Research discovery', icon: Compass },
]

export const relatedStudentPages = [
  { href: '/student/handover', label: 'Collect & return', icon: ArrowLeftRight },
  { href: '/student/incidents', label: 'Report an incident', icon: ShieldAlert },
]

export const NAV: Record<NavigationRole, NavGroup[]> = {
  personal: [
    { heading: 'My workspace', items: [
      { href: '/explore', label: 'Explore equipment', icon: Search },
      ...research,
    ] },
  ],
  student: [
    {
      heading: 'Workspace',
      items: [
        { href: '/student/dashboard', label: 'Home', icon: LayoutDashboard },
        { href: '/student/explore', label: 'Explore', icon: Search },
        { href: '/student/bookings', label: 'Bookings', icon: CalendarCheck },
        { href: '/student/saved', label: 'Saved', icon: Bookmark },
      ],
    },
    { heading: 'Research', items: [...research.slice(2), { href: '/student/planner', label: 'Session planner', icon: CalendarCheck }] },
    { heading: 'My university', items: [...research.slice(0,2), {href:'/student/memberships', label:'Memberships', icon: UsersRound}] },
  ],
  owner: [
    {
      heading: 'Overview',
      items: [{ href: '/owner/dashboard', label: 'Overview', icon: LayoutDashboard }],
    },
    {
      heading: 'Resource management',
      items: [
        { href: '/owner/resources', label: 'Equipment', icon: FlaskConical },
        { href: '/owner/access', label: 'Access & pricing', icon: Settings2 },
        { href: '/owner/resources/new', label: 'Add resource', icon: PlusCircle },
      ],
    },
    {
      heading: 'Operations',
      items: [
        { href: '/owner/requests', label: 'Booking requests', icon: ClipboardList },
        { href: '/owner/handover', label: 'Handover', icon: ArrowLeftRight },
        { href: '/owner/incidents', label: 'Incidents', icon: ShieldAlert },
        { href: '/training', label: 'Safety & training', icon: ShieldAlert },
        { href: '/equipment', label: 'Equipment service', icon: Settings2 },
        { href: '/owner/lab', label: 'Lab operations', icon: CalendarCheck },
        { href: '/owner/activity', label: 'Activity', icon: Activity },
      ],
    },
    {
      heading: 'Account',
      items: [{ href: '/owner/profile', label: 'Account', icon: UserRound }],
    },
  ],
  institution: [
    {
      heading: 'Workspace',
      items: [
        { href: '/institution/dashboard', label: 'Overview', icon: LayoutDashboard },
        { href: '/institution', label: 'Members', icon: UsersRound },
      ],
    },
    {
      heading: 'Verification',
      items: [
        { href: '/institution/dashboard#memberships', label: 'Verification requests', icon: ClipboardList },
        { href: '/institution/onboarding', label: 'University setup', icon: Building2 },
        { href: '/institution/access', label: 'Institutional access', icon: Building2 },
      ],
    },
    {
      heading: 'Operations',
      items: [
        { href: '/institution/incidents', label: 'Incidents', icon: ShieldAlert },
        { href: '/institution/activity', label: 'Activity history', icon: Activity },
        { href: '/institution/lab', label: 'Calibration', icon: FlaskConical },
        { href: '/institution/pilot', label: 'Campus readiness', icon: ShieldAlert },
        { href: '/equipment', label: 'Equipment service', icon: Settings2 },
        { href: '/institution/finance', label: 'Finance review', icon: ClipboardList },
        { href: '/institution/reports', label: 'Reports', icon: ChartColumn },
        { href: '/institution/settings', label: 'Booking rules', icon: Settings2 },
      ],
    },
    {
      heading: 'Account',
      items: [
        { href: '/institution/profile', label: 'Account', icon: UserRound },
        { href: '/institution/dashboard#settings', label: 'Institution details', icon: Building2 },
      ],
    },
  ],
}

for (const groups of [NAV.owner, NAV.institution]) {
  groups.splice(-1, 0, {
    heading: 'Research & access',
    items: [
      ...research.filter(item => groups !== NAV.owner || item.href !== '/training'),
      { href: '/projects/supervisor', label: 'Faculty supervision', icon: FlaskConical },
    ],
  })
}

for (const groups of Object.values(NAV)) {
  groups.push({ heading: groups === NAV.student ? 'Account' : 'Preferences', items: [
    ...(groups === NAV.student ? [
      { href: '/student/profile', label: 'Profile', icon: UserRound },
      { href: '/student/activity', label: 'Activity history', icon: Activity },
    ] : []),
    { href: '/support', label: 'Get support', icon: LifeBuoy },
    { href: '/security', label: 'Security & privacy', icon: ShieldCheck },
    { href: '/preferences', label: 'Reading & installation', icon: Settings2 },
    { href: '/offline', label: 'Offline reader', icon: Bookmark },
  ] })
}

export const ROLE_LABEL: Record<NavigationRole, string> = {
  personal: 'Personal workspace',
  student: 'Student / researcher',
  owner: 'Equipment manager',
  institution: 'Institution admin',
}

// Each workspace has five primary destinations within thumb reach.
// Keep the full labels in the main menu, and reuse its icons and URLs here.
function shortcuts(role: Role, labels: Record<string, string>): NavItem[] {
  const items = NAV[role].flatMap(group => group.items)
  return Object.entries(labels).map(([page, label]) => {
    const href = page ? `/${role}/${page}` : `/${role}`
    const item = items.find(entry => entry.href === href)
    if (!item) throw new Error('Unknown mobile destination ' + href)
    return { ...item, label }
  })
}

export const MOBILE_NAV = {
  personal: NAV.personal[0].items.slice(0, 5).map((item, index) => ({
    ...item, label: ['Explore', 'Campuses', 'Requests', 'Projects', 'Training'][index],
  })),
  student: [...NAV.student[0].items, {href:'/student/more', label:'More', icon:Ellipsis}],
  owner: shortcuts('owner', {
    dashboard: 'Home', resources: 'Equipment', requests: 'Requests', handover: 'Handover', incidents: 'Incidents',
  }),
  institution: shortcuts('institution', {
    dashboard: 'Home', '': 'Members', incidents: 'Incidents', reports: 'Reports', settings: 'Rules',
  }),
}
