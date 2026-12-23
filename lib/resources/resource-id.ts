const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function isResourceId(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value)
}

export const MAX_SHORTLIST = 4

export function shortlistIds(items?: string[] | string) {
  const ids = items === undefined ? [] : Array.isArray(items) ? items : [items]
  if (ids.length > MAX_SHORTLIST || !ids.every(isResourceId)) return []
  return [...new Set(ids.map(id => id.toLowerCase()))]
}

export function shortlistHref(items: string[]) {
  const params = new URLSearchParams()
  for (const id of shortlistIds(items)) params.append('item', id)
  return '/explore/compare?' + params
}
