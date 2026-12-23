export type ProjectList = { name: string; ids: string[] }
export const MAX_PROJECTS = 20
export const MAX_NAME = 60

export function projectName(value: unknown) {
  if (typeof value !== 'string') return ''
  const name = value.normalize('NFC').trim().replace(/\s+/gu, ' ')
  if (name.length > MAX_NAME || /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(name)) return ''
  return name
}

// Browser data is untrusted. Strip extra fields and revalidate all IDs before navigation.
export function readProjects(raw: string | null, validateIds: (ids: string[]) => string[]): ProjectList[] {
  if (!raw || raw.length > 20000) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const seen = new Set<string>()
  const projects: ProjectList[] = []
  for (const item of parsed.slice(0, MAX_PROJECTS)) {
    const name = projectName(item?.name)
    if (!name || seen.has(name.toLowerCase()) || !Array.isArray(item.ids)) continue
    const ids = validateIds(item.ids)
    if (!ids.length) continue
    projects.push({ name, ids })
    seen.add(name.toLowerCase())
  }
  return projects
}
