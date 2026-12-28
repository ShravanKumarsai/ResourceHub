import { INDIA_ZONE } from '@/lib/format'

// Reuse the locale formatter across the directory, review queue and dashboard.
// The full date includes the year for older booking and membership records.
const timestamp = new Intl.DateTimeFormat('en-GB', {
  timeZone: INDIA_ZONE,
  dateStyle: 'medium',
  timeStyle: 'short',
})

export function institutionDateTime(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : timestamp.format(date) + ' IST'
}
