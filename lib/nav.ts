import {
  Activity, GraduationCap, Landmark, Wrench, Compass, LockKeyhole, NotebookTabs,
  ArrowLeftRight,
  Bookmark,
  Building2,
  ChartColumn,
  CalendarCheck,
  ClipboardList,
  FlaskConical,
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

const preferences: NavGroup = {
  heading: 'Personal',
  items: [
    { href: '/security', label: 'Security & privacy', icon: LockKeyhole },
    { href: '/preferences', label: 'Display & language', icon: Settings2 },
  ],
}
const safety = { href: '/training', label: 'Training passport', icon: GraduationCap }
const maintenance = { href: '/equipment', label: 'Equipment service', icon: Wrench }
const research = { href: '/projects', label: 'Research projects', icon: FlaskConical }
const supervision = { href: '/projects/supervisor', label: 'Faculty supervision', icon: NotebookTabs }

export const NAV: Record<Role, NavGroup[]> = {
  student: [
    {
      heading: 'Workspace',
      items: [
        { href: '/student/dashboard', label: 'Home', icon: LayoutDashboard },
        { href: '/student/explore', label: 'Explore', icon: Search },
        { href: '/student/bookings', label: 'Bookings', icon: CalendarCheck },
        { href: '/student/saved', label: 'Saved', icon: Bookmark },
        { href: '/student/profile', label: 'Account', icon: UserRound },
      ],
    },
    {
      heading: 'Plan',
      items: [
        { href: '/student/planner', label: 'Session planner', icon: CalendarCheck },
        { href: '/discover', label: 'Research discovery', icon: Compass },
        safety,
        { href: '/offline', label: 'Offline bookings', icon: Bookmark },
      ],
    },
    {
      heading: 'Institutions',
      items: [
        { href: '/universities', label: 'Universities', icon: Building2 },
        research,
        { href: '/access', label: 'My applications', icon: ClipboardList },
      ],
    },
    {
      heading: 'Shortcuts',
      items: [
        { href: '/student/handover', label: 'Collect & return', icon: ArrowLeftRight },
        { href: '/student/incidents', label: 'Report an incident', icon: ShieldAlert },
        { href: '/student/activity', label: 'Activity history', icon: Activity },
      ],
    },
    preferences,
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
        { href: '/owner/lab', label: 'Lab operations', icon: CalendarCheck },
        { href: '/owner/activity', label: 'Activity', icon: Activity },
      ],
    },
    {
      heading: 'Account',
      items: [{ href: '/owner/profile', label: 'Account', icon: UserRound }],
    },
    { heading: 'Research', items: [research, supervision, maintenance, safety] },
    preferences,
  ],
  institution: [
    {
      heading: 'Workspace',
      items: [
        { href: '/institution/dashboard', label: 'Overview', icon: LayoutDashboard },
        { href: '/institution/onboarding', label: 'University setup', icon: Landmark },
        { href: '/institution', label: 'Members', icon: UsersRound },
      ],
    },
    {
      heading: 'Verification',
      items: [
        { href: '/institution/dashboard#memberships', label: 'Verification requests', icon: ClipboardList },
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
        { href: '/institution/finance', label: 'Finance review', icon: Landmark },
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
    { heading: 'Research', items: [research, supervision, maintenance, safety] },
    preferences,
  ],
}

export const ROLE_LABEL: Record<Role, string> = {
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
  student: NAV.student[0].items,
  owner: shortcuts('owner', {
    dashboard: 'Home', resources: 'Equipment', requests: 'Requests', handover: 'Handover', incidents: 'Incidents',
  }),
  institution: shortcuts('institution', {
    dashboard: 'Home', '': 'Members', incidents: 'Incidents', reports: 'Reports', settings: 'Rules',
  }),
}
