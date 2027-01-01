// Only known read-only UI destinations and non-sensitive selectors can survive sign-in.
// A return path never selects a grant, issues an action, or carries application text.
const route = /^\/(?:auth\/status|access|security|support|equipment|reviews|training|projects(?:\/supervisor)?|preferences|offline|universities|discover|explore|student\/(?:dashboard|more|memberships|bookings|planner|saved|profile|activity|handover|explore|notifications|incidents)|owner\/(?:dashboard|resources|access|requests|handover|incidents|lab|activity|notifications|profile)|institution(?:\/(?:dashboard|access|onboarding|reports|incidents|finance|profile|lab|pilot|activity|settings|notifications))?)$/
const id = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const keys = ['id','projectId','case','edit','renew','draft','institution','resource','booking','ticket']
export function returnPath(input: unknown): string | undefined {
  if (typeof input !== 'string' || input.length > 1500 || !/^\/[a-z]/.test(input) || /[\\#\x00-\x1f]/.test(input)) return
  const [path, search] = input.split('?')
  const [, prefix, detail] = path.match(/^(\/(?:universities|resources|student\/explore|owner\/resources))\/([^/]+)$/) ?? []
  if (!route.test(path) && !(prefix && id.test(detail))) return
  const source = new URLSearchParams(search)
  const params = new URLSearchParams()
  for (const key of keys) {
    const value = source.get(key)
    if (value && (id.test(value) || (key === 'draft' && value === '00000000-0000-4000-8000-000000000000'))) params.set(key, value)
  }
  const kind = source.get('kind')
  if (path === '/access' && kind && /^(student|visit|researcher|institution)$/.test(kind)) params.set('kind', kind)
  if (path==='/access' && source.get('disputes')==='1') params.set('disputes','1')
  if (source.get('resume') === '1') params.set('resume','1')
  return path + (params.size ? '?' + params.toString() : '')
}
