// IST has a fixed offset. Keep query boundaries as instants and export local civil time.
const istOffset = 330 * 60_000

export function reportTimestamp(value: string) {
  return new Date(Date.parse(value) + istOffset).toISOString().slice(0, 19).replace('T', ' ')
}

export function reportWindow(value: unknown, now = new Date()) {
  const days = value === '7' ? 7 : value === '90' ? 90 : 30
  const from = new Date(now.getTime() + istOffset)
  from.setUTCHours(0, 0, 0, 0)
  from.setUTCDate(from.getUTCDate() - days + 1)
  return { days, from: new Date(from.getTime() - istOffset).toISOString(), until: now.toISOString() }
}

type Resource = { name: string; location: string } | null
type Entry = { resource_id: string; resources: Resource; status: string }
type Booking = Entry & { starts_at: string; ends_at: string }

function counters() {
  return { bookings: 0, completed: 0, cancelled: 0, hours: 0, incidents: 0, unresolved: 0 }
}

type Row = ReturnType<typeof counters> & { name: string; location: string }

// Keep only anonymous counters as each page arrives. Even an aggregate of a hidden
// resource is grouped with other restricted resources, never identified separately.
export function reportBuilder() {
  const rows = new Map<string, Row>()
  const total = counters()
  function rowFor(entry: Entry) {
    const key = entry.resources ? entry.resource_id : 'restricted'
    let row = rows.get(key)
    if (!row) {
      row = {
        ...counters(),
        name: entry.resources?.name ?? 'Restricted resources',
        location: entry.resources?.location ?? '',
      }
      rows.set(key, row)
    }
    return row
  }
  return {
    booking(entry: Booking) {
      const duration = (Date.parse(entry.ends_at) - Date.parse(entry.starts_at)) / 3_600_000
      for (const target of [total, rowFor(entry)]) {
        target.bookings++
        if (entry.status === 'completed') target.completed++
        if (entry.status === 'cancelled') target.cancelled++
        if (['approved', 'in_use', 'completed'].includes(entry.status)) target.hours += duration
      }
    },
    incident(entry: Entry) {
      for (const target of [total, rowFor(entry)]) {
        target.incidents++
        if (entry.status !== 'resolved') target.unresolved++
      }
    },
    summary() {
      return { total, rows: [...rows.values()].sort((a, b) => b.hours - a.hours || a.name.localeCompare(b.name)) }
    },
  }
}

function cell(value: string | number) {
  if (typeof value === 'number') return String(value)
  // Protect spreadsheet users even if leading whitespace masks a formula.
  const plain = value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()
  const text = /^[=+@\-＝＋＠－]/u.test(plain) ? "'" + plain : plain
  return '"' + text.replaceAll('"', '""') + '"'
}

export function reportCsv(window: ReturnType<typeof reportWindow>, rows: Row[]) {
  const header = ['From IST','Until IST','Resource','Location','Bookings','Completed','Cancelled','Reserved hours','Incidents','Unresolved']
  const data = rows.map(row => [
    reportTimestamp(window.from), reportTimestamp(window.until), row.name, row.location, row.bookings, row.completed,
    row.cancelled, row.hours.toFixed(2), row.incidents, row.unresolved,
  ])
  return '\ufeff' + [header, ...data].map(line => line.map(cell).join(',')).join('\r\n') + '\r\n'
}
