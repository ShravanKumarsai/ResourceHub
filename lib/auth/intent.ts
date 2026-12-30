// This is a draft only. Neither access nor a booking can be granted from URL or account metadata.
const uuid = /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i
const clock = /^([01]\d|2[0-3]):[0-5]\d$/
const ttl = 86_400_000
export type BookingIntent = { resource: string; campus?: string; date?: string; start?: string; end?: string; expires: number }

export function bookingIntent(input: unknown, now = Date.now()): BookingIntent | undefined {
  if (!input || typeof input !== 'object') return
  const { resource, campus, date, start, end, expires = now + ttl } = input as Record<string, unknown>
  if (typeof resource !== 'string' || !uuid.test(resource) ||
      typeof expires !== 'number' || !Number.isSafeInteger(expires) || expires <= now || expires > now + ttl) return
  const intent: BookingIntent = { resource, expires }
  if (typeof campus === 'string' && uuid.test(campus)) intent.campus = campus
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return intent
  const day = Date.parse(date)
  if (!Number.isFinite(day) || new Date(day).toISOString().slice(0,10) !== date ||
      day < now + 330 * 60_000 - ttl || day > now + 366 * ttl) return intent
  intent.date = date
  if (typeof start === 'string' && typeof end === 'string' && clock.test(start) && clock.test(end) &&
      start < end && Date.parse(date + 'T' + start + ':00+05:30') > now) {
    intent.start = start
    intent.end = end
  }
  return intent
}

export function authHref(path: '/register' | '/login', intent?: BookingIntent) {
  if (!intent) return path
  const params = new URLSearchParams({ resource: intent.resource })
  for (const key of ['campus','date','start','end'] as const) if (intent[key]) params.set(key, intent[key])
  return path + '?' + params.toString()
}

export function studentHref(intent?: BookingIntent) {
  if (!intent) return '/student/dashboard'
  const params = new URLSearchParams()
  for (const key of ['date','start','end','campus'] as const) if (intent[key]) params.set(key, intent[key])
  return '/student/explore/' + intent.resource + (params.size ? '?' + params.toString() : '')
}

export function saveIntent(intent?: BookingIntent) {
  document.cookie = 'rh_booking_intent=' + (intent ? encodeURIComponent(JSON.stringify(intent)) : '') +
    '; Path=/auth; Max-Age=' + (intent ? 1800 : 0) + '; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '')
}

export function restoreIntent(resource: unknown, cookie: string | undefined, signup: unknown, now = Date.now()) {
  let saved: unknown
  try { if (cookie && cookie.length < 1024) saved = JSON.parse(decodeURIComponent(cookie)) } catch { /* stale draft */ }
  for (const raw of [saved, signup]) {
    if (typeof raw !== 'object' || !raw || !('expires' in raw)) continue
    const intent = bookingIntent(raw, now)
    if (intent && (!resource ? raw === signup : resource === intent.resource)) return intent
  }
  return bookingIntent({ resource }, now)
}

// Carry only a known form and identifiers through sign-in. Never accept a
// return URL, an authorization decision, or sensitive application fields.
export type AccessIntent = {
  kind: 'student' | 'visit' | 'researcher' | 'institution'
  institution?: string
  resource?: string
  projectId?: string
  case?: string
}

export function accessIntent(input: unknown): AccessIntent | undefined {
  if (!input || typeof input !== 'object') return
  const { kind, institution, resource, projectId, case: caseId } = input as Record<string, unknown>
  if (kind !== 'student' && kind !== 'visit' && kind !== 'researcher' && kind !== 'institution') return
  const result: AccessIntent = { kind }
  if (typeof caseId === 'string' && uuid.test(caseId)) return { kind, case: caseId }
  if (kind === 'researcher' && typeof projectId === 'string' && uuid.test(projectId)) result.projectId = projectId
  if (kind !== 'institution' && typeof institution === 'string' && uuid.test(institution)) result.institution = institution
  if ((kind === 'visit' || kind === 'researcher') && typeof resource === 'string' && uuid.test(resource)) result.resource = resource
  return result
}

export function accessHref(path: '/access' | '/login' | '/register', draft: AccessIntent) {
  const safe = accessIntent(draft)
  if (path === '/access' && safe?.case) return '/access?case=' + safe.case
  return safe ? path + '?' + new URLSearchParams(safe) : path
}
