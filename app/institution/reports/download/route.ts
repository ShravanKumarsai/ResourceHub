import { institutionReport } from '@/lib/institution/report-queries'
import { reportCsv } from '@/lib/institution/report'

export async function GET(request: Request) {
  const report = await institutionReport(new URL(request.url).searchParams.get('days'))
  const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
  if (!report) return new Response('Report unavailable. Try again later.', { status: 503, headers })
  return new Response(reportCsv(report.window, report.rows), {
    headers: {
      ...headers,
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="resourcehub-' + report.window.days + '-days.csv"',
    },
  })
}
