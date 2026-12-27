import { calendarFile, type CalendarEvent } from '@/app/bookings/calendar'
import { createAdminClient } from '@/lib/notifications/admin-client'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex' }
  const token = new URL(request.url).searchParams.get('key')
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return new Response(null, { status: 404, headers })
  try {
    const { data, error } = await createAdminClient().rpc('booking_calendar_feed', { p_token: token })
    if (error) throw error
    if (!Array.isArray(data)) return new Response(null, { status: 404, headers })
    return new Response(calendarFile(data as CalendarEvent[]), {
      headers: { ...headers, 'Content-Type': 'text/calendar; charset=utf-8' },
    })
  } catch {
    return new Response(null, { status: 503, headers })
  }
}
