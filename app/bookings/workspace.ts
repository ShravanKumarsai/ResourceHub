import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'
import type { Booking, BookingStatus } from '@/lib/types'
import { indiaDate, indiaTime } from '@/lib/format'

export type QueueBooking = Booking & {
  simple?: boolean
  accessReview?: { owner: string; deadline: string; institution: string } | null
  accessKind?: 'student' | 'researcher' | 'visit'
  resourceName: string
  startsAt: string
  endsAt: string
  updatedAt: string
  reviewedAt: string | null
  history: boolean
  seriesId: string | null
  appealed: boolean | null
  replacement: string | null
  cleared: boolean | null
  overlaps: { id: string; status: string; start: string; end: string; earlier: boolean; createdAt: string }[] | null
}
type Waiting = Database['public']['Functions']['list_my_resource_waiting_list']['Returns'][number] & {
  name: string
  watch: string | null
  under_repair: boolean
}
type Cursor = { id: string; tier: number; key: string; clock: string }
export type QueuePage = {
  clock: string
  awaitingDecision: number
  rows: QueueBooking[]
  waiting: Waiting[] | null
  next: Cursor | null
  count: number
  counts: Partial<Record<BookingStatus, number>> | null
}
export type Query = {
  status: 'all' | BookingStatus
  period: string
  search: string
  cursors: Cursor[]
}
export const firstPage: Query = { status: 'all', period: 'all', search: '', cursors: [] }

export async function readPage(client: SupabaseClient<Database>, manager: boolean, query = firstPage, signal?: AbortSignal) {
  const request = client.rpc('booking_workspace', {
    p_manager: manager, p_status: query.status, p_period: query.period,
    p_search: query.search, p_after: query.cursors.at(-1) ?? null,
  })
  const { data, error } = await (signal ? request.abortSignal(signal) : request)
  if (error || !data) throw new Error('Unable to refresh bookings. Check your connection and try again.')
  const page = data as unknown as QueuePage
  page.rows = page.rows.map(row => ({
    ...row, date: indiaDate(row.startsAt), start: indiaTime(row.startsAt), end: indiaTime(row.endsAt),
  }))
  return page
}
