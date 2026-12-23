import type { Availability } from '@/lib/types'

export const PAGE_SIZE = 12
export const QUERY_LIMIT = 160
export const AVAILABILITY: Availability[] = ['available', 'limited', 'unavailable']

export interface Filters {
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
  const cost = params.get('cost')
  const sort = params.get('sort')
  const page = Number(params.get('page'))
  return {
    q: (params.get('q') ?? '').slice(0, QUERY_LIMIT),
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
  if (filters.q) params.set('q', filters.q)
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
  categories: Facet[]
  institutions: Facet[]
  availability: Facet[]
  page: number
  total: number
}
