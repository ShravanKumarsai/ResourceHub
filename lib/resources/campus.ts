export const modes = {
  internal: 'Host institution only',
  external: 'Open to external applications',
  partners: 'Host and partner students',
  department: 'Single department',
  restricted: 'Individual approvals only',
}

export type Mode = keyof typeof modes
export type AccessKind = 'student' | 'researcher' | 'visit'
export const kindLabels: Record<AccessKind, string> = {
  student: 'Host student',
  researcher: 'Researcher',
  visit: 'Visiting student',
}

export interface Campus {
  id: string
  name: string
  slug: string
  support_email: string | null
  review_days: number | null
  description: string | null
  city: string | null
  website: string | null
  domain: string | null
  departments: string[]
  partners: string[]
  available?: number
  subjects?: string[]
  mark?: string
  resource_count: number
}

export interface ResourcePolicy {
  resource_id: string
  institution_id: string
  mode: Mode
  department: string | null
  visitor_rate: number | null
  partner_rate: number | null
}

export interface Directory {
  institutions: Campus[]
  policies: ResourcePolicy[]
}

export interface CampusResource {
  id: string
  name: string
  institution_id: string
  category: string
  location: string
  hourly_rate: number
  availability: 'available' | 'limited' | 'unavailable'
  under_repair: boolean
  training: string[]
}

export type Pricing = Pick<ResourcePolicy, 'mode' | 'department' | 'visitor_rate' | 'partner_rate'>

export type BookingTerms = {
  kind: AccessKind
  hourly_rate: number
  project: string | null
}
export type AccessWindow = BookingTerms & { valid_from: string | null; valid_until: string | null }

export interface Quote extends Pricing {
  windows?: AccessWindow[]
  allowed: boolean
  hourly_rate: number
  kind: AccessKind | null
  valid_from: string | null
  valid_until: string | null
}

export interface OwnerAccess {
  policies: ResourcePolicy[]
  bookings: { booking_id: string; kind: AccessKind; hourly_rate: number; project: string | null }[]
  totals: { resource_id: string; kind: AccessKind; count: number; hours: number }[]
}

export function websiteUrl(value: string | null) {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null
  } catch {
    return null
  }
}

export function applicationOptions(mode: Mode) {
  return {
    student: mode !== 'restricted',
    researcher: mode === 'external' || mode === 'restricted',
    visit: mode === 'external' || mode === 'partners',
  }
}

export function directoryResults(directory: Directory, term: string, audience: string) {
  const query = term.toLowerCase().trim().split(/\s+/)
  const visits = new Set<string>()
  const researchers = new Set<string>()
  for (const policy of directory.policies) {
    const options = applicationOptions(policy.mode)
    if (options.visit) visits.add(policy.institution_id)
    if (options.researcher) researchers.add(policy.institution_id)
  }
  return directory.institutions.flatMap(campus => {
    const visit = visits.has(campus.id)
    const researcher = researchers.has(campus.id)
    if ((audience === 'visit' && !visit) || (audience === 'researcher' && !researcher)) return []
    const text = [campus.name, campus.city, campus.domain, ...campus.departments, ...(campus.subjects ?? [])].join(' ').toLowerCase()
    return query.every(word => text.includes(word)) ? [{ campus, visit, researcher }] : []
  })
}

export function parseRate(value: FormDataEntryValue | null) {
  if (value == null || value === '') return null
  if (typeof value !== 'string' || !/^\d{1,8}(\.\d{1,2})?$/.test(value)) return NaN
  return Number(value)
}

// Approval dates include the last day in India. A session can end at midnight.
export function withinAccessDates(session: { start: string; end: string }, quote: Pick<Quote, 'valid_from' | 'valid_until'>) {
  const starts = quote.valid_from ? Date.parse(quote.valid_from + 'T00:00:00+05:30') : -Infinity
  const expires = quote.valid_until ? Date.parse(quote.valid_until + 'T00:00:00+05:30') + 86400000 : Infinity
  return Date.parse(session.start) >= starts && Date.parse(session.end) <= expires
}

// The server orders overlapping approvals by precedence. The same one grant
// must cover the whole session, even when two periods are consecutive.
export function accessWindows(quote: Quote): AccessWindow[] {
  if (!quote.allowed || !quote.kind) return []
  return quote.windows ?? [{ ...quote, kind: quote.kind, project: null }]
}

export function sessionTerms(windows: AccessWindow[], session: { start: string; end: string }): BookingTerms | null {
  const grant = windows.find(window => withinAccessDates(session, window))
  return grant && { kind: grant.kind, hourly_rate: grant.hourly_rate, project: grant.project } || null
}

export function slotGuidance(item: { repair: boolean; state: string }) {
  if (item.repair) return 'Under maintenance. Choose another resource or wait for repairs.'
  switch (item.state) {
    case 'Expired': return 'This time has passed. Select a future session.'
    case 'Outside hours': return 'Outside opening hours. Choose an open time on the schedule.'
    case 'Servicing': return 'Scheduled maintenance. Choose a time outside the service window.'
    case 'Occupied': return 'Reserved or held. Select a free time or join the waiting list if offered.'
    default: return item.state
  }
}
