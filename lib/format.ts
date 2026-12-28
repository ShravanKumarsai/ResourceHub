import type {
  Availability,
  BookingStatus,
  ConditionRating,
  IncidentSeverity,
  IncidentStatus,
} from './types'

export const INDIA_ZONE = 'Asia/Kolkata'
const calendarDay = new Intl.DateTimeFormat('sv-SE', {
  timeZone: INDIA_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
})
const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: INDIA_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})
const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2,
})

export function indiaDate(value: Date | string | number = Date.now()) {
  return calendarDay.format(new Date(value))
}

export function indiaTime(value: Date | string | number) {
  return clock.format(new Date(value))
}

export function formatINR(rate: number) {
  return rupees.format(rate)
}

// Only four display variants are used. Reuse their ICU formatters for
// lists of bookings instead of resolving locale and timezone per cell.
function dayFormatter(weekday: boolean, year: boolean) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: INDIA_ZONE,
    weekday: weekday ? 'short' : undefined,
    day: 'numeric',
    month: 'short',
    year: year ? 'numeric' : undefined,
  })
}
const dates = { short: dayFormatter(false, false), full: dayFormatter(false, true) }
const weekdays = { short: dayFormatter(true, false), full: dayFormatter(true, true) }

export function formatDate(iso: string, opts?: { weekday?: boolean; year?: boolean }) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return 'Invalid Date'
  const formats = opts?.weekday ? weekdays : dates
  return (opts?.year === false ? formats.short : formats.full).format(d)
}

export function getTodayIso() {
  return indiaDate()
}

export function formatDateTime(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return 'Invalid Date'
  return `${dates.short.format(d)}, ${clock.format(d)} IST`
}

export function durationHours(start: string, end: string) {
  const [sh, sm] = start.split(':').map(Number)
  const [eh, em] = end.split(':').map(Number)
  return (eh * 60 + em - (sh * 60 + sm)) / 60
}

export function overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string) {
  return aStart < bEnd && bStart < aEnd
}

export function formatPrice(rate: number) {
  return rate === 0 ? 'No charge' : `${formatINR(rate)} / hour`
}

export const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = {
  pending: 'Pending approval',
  approved: 'Approved',
  'in-use': 'In use',
  completed: 'Completed',
  rejected: 'Declined',
  cancelled: 'Cancelled',
}

export const AVAILABILITY_LABEL: Record<Availability, string> = {
  available: 'Available',
  limited: 'Limited availability',
  unavailable: 'Unavailable',
}

export const SEVERITY_LABEL: Record<IncidentSeverity, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
}

export const INCIDENT_STATUS_LABEL: Record<IncidentStatus, string> = {
  open: 'Open',
  investigating: 'Investigating',
  resolved: 'Resolved',
}

export const CONDITION_LABEL: Record<ConditionRating, string> = {
  excellent: 'Excellent',
  good: 'Good',
  minor_wear: 'Minor wear',
  damaged: 'Damaged',
}
