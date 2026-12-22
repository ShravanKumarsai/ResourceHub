import type { Availability, Resource } from '@/lib/types'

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
    [...new Set(params.getAll(key).map((s) => s.trim()).filter(Boolean))]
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
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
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

function fold(text: string) {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

export function indexCatalogue(resources: Resource[]) {
  return resources.filter((r) => r.listed && !r.archivedAt).map((resource) => {
    const name = fold(resource.name)
    const category = fold(resource.category)
    const details = fold([
      resource.institution, resource.description, resource.location, ...resource.highlights,
      ...resource.specs.map(({ label, value }) => `${label} ${value}`),
    ].join(' '))
    return { resource, name, category, details }
  })
}

export function searchCatalogue(index: ReturnType<typeof indexCatalogue>, filters: Filters) {
  const query = fold(filters.q)
  const terms = query ? [...new Set(query.split(' '))] : []
  const matches: { resource: Resource; score: number }[] = []
  // Count each facet against the other active filters, so adding a sibling option still works.
  const categories = new Map<string, number>()
  const institutions = new Map<string, number>()
  const availability = new Map<string, number>()
  const count = (counts: Map<string, number>, key: string) => counts.set(key, (counts.get(key) ?? 0) + 1)

  for (const { resource, name, category, details } of index) {
    if (filters.cost === 'free' && resource.hourlyRate !== 0) continue
    if (filters.cost === 'paid' && resource.hourlyRate <= 0) continue
    if (!terms.every((term) => name.includes(term) || category.includes(term) || details.includes(term))) continue

    const inCategory = !filters.categories.length || filters.categories.includes(resource.category)
    const inInstitution = !filters.institutions.length || filters.institutions.includes(resource.institution)
    const hasAvailability = !filters.availability.length || filters.availability.includes(resource.availability)
    if (inInstitution && hasAvailability) count(categories, resource.category)
    if (inCategory && hasAvailability) count(institutions, resource.institution)
    if (inInstitution && inCategory) count(availability, resource.availability)
    if (!(inCategory && inInstitution && hasAvailability)) continue

    // Stable sort keeps the newest listing first for ties and blank searches.
    const score = !query ? 0 : name === query ? 5 : name.startsWith(query) ? 4
      : name.includes(query) ? 3 : terms.every((term) => name.includes(term)) ? 2
      : category.includes(query) ? 1 : 0
    matches.push({ resource, score })
  }
  matches.sort((a, b) => {
    switch (filters.sort) {
      case 'name': return a.resource.name.localeCompare(b.resource.name, 'en', { numeric: true })
      case 'availability': return AVAILABILITY.indexOf(a.resource.availability) - AVAILABILITY.indexOf(b.resource.availability)
      case 'price': return a.resource.hourlyRate - b.resource.hourlyRate
      default: return b.score - a.score
    }
  })

  const pageCount = Math.max(1, Math.ceil(matches.length / PAGE_SIZE))
  const page = Math.min(filters.page, pageCount)
  const start = (page - 1) * PAGE_SIZE
  return {
    counts: { categories, institutions, availability },
    resources: matches.slice(start, start + PAGE_SIZE).map((m) => m.resource),
    total: matches.length,
    page,
    pageCount,
  }
}
