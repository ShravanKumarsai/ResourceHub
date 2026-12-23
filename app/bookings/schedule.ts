// Keep scheduling in the same UTC time base as the database, independent of browser locale.
export function parseUtcDate(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)) return null
  const parsed = new Date(value)
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 19) !== value.slice(0, 19)) return null
  return parsed
}

export function sessionPhase(start: string, end: string, now: number) {
  if (now < Date.parse(start)) return 'upcoming'
  if (now < Date.parse(end)) return 'due'
  return 'past'
}

// Same-day sessions in half-hour increments, 08:00 to 20:00 lab time.
export const SESSION_TIMES = Array.from({ length: 25 }, (_, i) =>
  `${String(8 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`,
)

export function allowedEnds(start: string, maxHours: number) {
  const index = SESSION_TIMES.indexOf(start)
  return index < 0 ? [] : SESSION_TIMES.slice(index + 1, index + 1 + maxHours * 2)
}

export function initialSlot(params: Pick<URLSearchParams, 'get'>, maxHours: number) {
  const date = params.get('date') ?? ''
  const start = params.get('start') ?? ''
  const end = params.get('end') ?? ''
  if (parseUtcDate(`${date}T00:00:00Z`) && allowedEnds(start, maxHours).includes(end)) {
    return { date, start, end }
  }
  return { date: '', start: '09:00', end: allowedEnds('09:00', maxHours)[0] ?? '09:30' }
}

// An overdue loan still needs a return report. Only collection has a time window.
export function handoverAction(status: string, start: string, end: string, now: number) {
  if (status === 'in_use' || status === 'in-use') return 'return'
  if (status !== 'approved' || !(Date.parse(start) < Date.parse(end))) return null
  const phase = sessionPhase(start, end, now)
  return phase === 'past' ? null : phase === 'due' ? 'checkout' : 'upcoming'
}
