import { getRecentResources } from '@/lib/resources/queries'
import { isResourceId } from '@/lib/resources/resource-id'

const headers = { 'Cache-Control': 'private, no-store' }

export async function GET(request: Request) {
  const ids = new URL(request.url).searchParams.getAll('id')
  if (!ids.length || ids.length > 4 || !ids.every(isResourceId)) {
    return Response.json({error: 'Invalid history'}, { status: 400, headers })
  }
  try {
    return Response.json(await getRecentResources([...new Set(ids)]), { headers })
  } catch {
    return Response.json({error: 'History unavailable'}, { status: 503, headers })
  }
}
