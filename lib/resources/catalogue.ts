import type { Availability } from '@/lib/types'

export const PAGE_SIZE = 12
export const QUERY_LIMIT = 160
export const AVAILABILITY: Availability[] = ['available', 'limited', 'unavailable']

export const REQUEST_STATUS = { available:'Accepting requests', limited:'Limited requests', unavailable:'Paused' }
export type Opening = { kind:'match'|'nearby'; start:string; end:string } | { kind:'none' }

export const ACCESS = { mine: 'Bookable by me', researchers: 'Accepting researchers', partner: 'Partner access', training: 'Training required' }
export type AccessFilter = keyof typeof ACCESS

export interface Filters {
  access: AccessFilter[]
  date: string
  start: string
  until: string
  minutes: number
  q: string
  categories: string[]
  institutions: string[]
  availability: Availability[]
  cost: 'any' | 'free' | 'paid'
  sort: 'relevance' | 'name' | 'availability' | 'price'
  page: number
}

export function readFilters(params: Pick<URLSearchParams, 'get' | 'getAll'>): Filters {
  const values = (key: string) =>
    [...new Set(params.getAll(key).map((s) => s.trim()).filter(Boolean))].slice(0, 40)
  const requested = params.get('date') ?? ''
  const date = /^\d{4}-\d{2}-\d{2}$/.test(requested) && Number.isFinite(Date.parse(requested)) &&
    new Date(requested).toISOString().slice(0,10) === requested ? requested : ''
  const clock = (s: string | null) => s && /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? s : ''
  const minutes = Number(params.get('minutes'))
  const cost = params.get('cost')
  const sort = params.get('sort')
  const page = Number(params.get('page'))
  return {
    date, start: clock(params.get('start')), until: clock(params.get('until')),
    minutes: Number.isInteger(minutes) && minutes > 0 && minutes <= 1440 && minutes % 15 === 0 ? minutes : 60,
    q: (params.get('q') ?? '').slice(0, QUERY_LIMIT),
    access: values('access').filter((key): key is AccessFilter => Object.hasOwn(ACCESS, key)),
    categories: values('category'),
    institutions: values('institution'),
    availability: values('availability').filter((s): s is Availability =>
      AVAILABILITY.includes(s as Availability),
    ),
    cost: cost === 'free' || cost === 'paid' ? cost : 'any',
    sort: sort === 'name' || sort === 'availability' || sort === 'price' ? sort : 'relevance',
    page: Number.isSafeInteger(page) && page > 0 && page <= 99_999_999 ? page : 1,
  }
}

export function catalogueQuery(filters: Filters) {
  const params = new URLSearchParams()
  if (filters.date) params.set('date',filters.date)
  if (filters.start) params.set('start',filters.start)
  if (filters.until) params.set('until',filters.until)
  if (filters.minutes !== 60) params.set('minutes',String(filters.minutes))
  if (filters.q) params.set('q', filters.q)
  filters.access.forEach(a => params.append('access', a))
  filters.categories.forEach((c) => params.append('category', c))
  filters.institutions.forEach((i) => params.append('institution', i))
  filters.availability.forEach((a) => params.append('availability', a))
  if (filters.cost !== 'any') params.set('cost', filters.cost)
  if (filters.sort !== 'relevance') params.set('sort', filters.sort)
  if (filters.page > 1) params.set('page', String(filters.page))
  return params.toString()
}

// Keep only catalogue parameters on detail links. Never navigate to a URL from the query string.
export function catalogueHref(path: string, from?: string | string[]) {
  const query = typeof from === 'string' && catalogueQuery(readFilters(new URLSearchParams(from)))
  return query ? `${path}?${query}` : path
}


// Common ways researchers phrase a task. Keep specific terms, model numbers
// and quoted equipment names intact. Results always come from public listings.
export function interpretSearch(filters: Filters): Filters {
  const typed = filters.q.trim()
  if (typed.startsWith('"') && typed.endsWith('"') && typed.length > 2) {
    return { ...filters, q: typed.slice(1,-1) }
  }
  let q = typed.replace(/^(?:i (?:need|want|am looking for)|find(?: me)?|show me|where can i (?:find|book|use)|looking for)\s+/i,'')
    .replace(/^(?:a |an |the )?(?:machine|tool|equipment|lab|space) (?:to|for)\s+/i, '')
    .replace(/^(?:a|an|the)\s+/i,'')
  let { cost, availability } = filters
  if (cost === 'any' && /^(?:free|no charge)(?:\s+|$)/i.test(q)) {
    cost = 'free'
    q = q.replace(/^(?:free|no charge)\s*/i, '')
  }
  if (!availability.length && /^available(?:\s+|$)/i.test(q)) {
    availability = ['available']
    q = q.replace(/^available\s*/i, '')
  }
  return { ...filters, q, cost, availability }
}

export type Facet = [string, number]
export type SearchPage = {
  openings?: Record<string, Opening | null>
  categories: Facet[]
  institutions: Facet[]
  availability: Facet[]
  page: number
  total: number
}

export function plannedTimes(filters: Filters, opening?: Opening | null) {
  const params = new URLSearchParams()
  if (!filters.date) return params
  params.set('date',filters.date)
  if (opening && opening.kind !== 'none') {
    params.set('start',opening.start)
    params.set('end',opening.end)
  } else if (filters.start) {
    const [h,m] = filters.start.split(':').map(Number)
    const end = h*60+m+filters.minutes
    const label = String(Math.floor(end/60)).padStart(2,'0')+':'+String(end%60).padStart(2,'0')
    if (end < 1440 && (!filters.until || label <= filters.until)) {
      params.set('start',filters.start)
      params.set('end',label)
    }
  }
  return params
}
