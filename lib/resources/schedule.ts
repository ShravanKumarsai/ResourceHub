export function dayAfter(day: string, offset: number) {
  const date = new Date(day + 'T12:00:00Z')
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

export function formatPeriod(period: { start: string; end: string }, zone: string) {
  const start = new Date(period.start)
  const end = new Date(period.end)
  const format = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const endLabel = format.format(end)
  return format.format(start) + '–' + (endLabel === '00:00' ? '24:00' : endLabel)
}
