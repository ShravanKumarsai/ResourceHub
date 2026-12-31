export type View = 'Day' | 'Week' | 'Month'

function shift(day: string, count: number) {
  const d = new Date(day + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + count)
  return d.toISOString().slice(0, 10)
}

export function dateRange(view: View, date: string, today: string) {
  if (view === 'Day') return { from: date, until: date }
  if (view === 'Week') return { from: date, until: shift(date, 6) }
  const start = date.slice(0, 7) + '-01'
  const next = shift(start, 31).slice(0, 7) + '-01'
  return { from: start < today ? today : start, until: shift(next, -1) }
}

export function dragRange(a: string, b: string) {
  return a < b ? { from: a, until: b } : { from: b, until: a }
}

export function sessionEnd(time: string, minutes: number) {
  const [h, m] = time.split(':').map(Number)
  const end = h * 60 + m + minutes
  return String(Math.floor(end / 60)).padStart(2, '0') + ':' + String(end % 60).padStart(2, '0')
}
