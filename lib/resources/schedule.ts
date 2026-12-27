// Keep the streamed HTML identical across Node and browser ICU versions.
// Intl.formatRange separators and weekday abbreviations vary by runtime.
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function scheduleDay(day: string) {
  const date = new Date(day + 'T00:00:00Z')
  return `${weekdays[date.getUTCDay()]} ${date.getUTCDate()} ${months[date.getUTCMonth()]}`
}

export function dayAfter(day: string, offset: number) {
  const date = new Date(day + 'T12:00:00Z')
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

// Many periods share the same lab clock, including on each selection.
const indiaClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

export function formatPeriod(period: { start: string; end: string }, zone: string) {
  const start = new Date(period.start)
  const end = new Date(period.end)
  const format = zone === 'Asia/Kolkata' ? indiaClock : new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const endLabel = format.format(end)
  return format.format(start) + '–' + (endLabel === '00:00' ? '24:00' : endLabel)
}

// A merged opening has exactly one earliest start. Never join separate
// openings across a pending request, held offer, closure or confirmed session.
export function fittingWindows(
  week: { day: string; periods: { state: string; start: string; end: string; step?: number }[] }[],
  minutes: number,
  maxHours: number,
) {
  if (!Number.isInteger(minutes) || minutes <= 0 || minutes > maxHours * 60) return []
  return week.flatMap(row => row.periods.flatMap(period => {
    if (period.state !== 'Open' || minutes % (period.step ?? 30)) return []
    const end = Date.parse(period.start) + minutes * 60_000
    if (end > Date.parse(period.end)) return []
    return [{ day: row.day, start: period.start, end: new Date(end).toISOString() }]
  }))
}
