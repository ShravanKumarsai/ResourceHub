import { safetyCenter } from '@/app/security/api'
import { requireAuthenticatedUser } from '@/lib/auth/server'

export const dynamic = 'force-dynamic'

const headers = {
  'Cache-Control': 'private, no-store, max-age=0',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Robots-Tag': 'noindex, nofollow',
}

// Respect the database's page cap even when it is smaller than our batch.
// Fail the export if records change mid-download instead of returning a truncated file.
async function collect<T>(
  read: (from: number, to: number) => PromiseLike<{ data: T[] | null; count: number | null; error: unknown }>,
) {
  const rows: T[] = []
  let expected: number | null = null
  do {
    const { data, count, error } = await read(rows.length, rows.length + 249)
    if (error || !data || count === null || (expected !== null && count !== expected)) {
      throw new Error('Unable to collect this account’s records.')
    }
    expected = count
    if (!data.length && rows.length !== expected) throw new Error('Incomplete account data.')
    rows.push(...data)
  } while (rows.length < expected)
  return rows
}

export async function GET(request: Request) {
  const site = request.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin' && site !== 'none') {
    return Response.json({ error: 'Open your profile to download this file.' }, { status: 403, headers })
  }

  // This uses the session-bound client and the same MFA checks as the profile.
  // Even an administrator gets only their own rows, across their memberships.
  const { supabase, user } = await requireAuthenticatedUser()
  if (!(await safetyCenter<boolean>('recent')).data) {
    return new Response(null,{status:303,headers:{...headers,Location:'/login?next=%2Fsecurity'}})
  }
  try {
    const [profile, preferences, memberships, bookings, notifications, saved, research] = await Promise.all([
      supabase.from('profiles').select('display_name,title,department,created_at,updated_at')
        .eq('id', user.id).maybeSingle(),
      supabase.from('notification_preferences').select('email_enabled,push_enabled,updated_at')
        .eq('user_id', user.id).maybeSingle(),
      collect((from, to) => supabase.from('institution_memberships')
        .select('id,institution_id,status,requested_role,requested_at,verified_at,institutions(name),institution_membership_roles(role)', { count: 'exact' })
        .eq('user_id', user.id).order('id').range(from, to)),
      collect((from, to) => supabase.from('bookings')
        .select('id,resource_id,institution_id,resources(name),starts_at,ends_at,purpose,status,created_at,updated_at,cancelled_at', { count: 'exact' })
        .eq('requester_user_id', user.id).order('id').range(from, to)),
      collect((from, to) => supabase.from('notifications')
        .select('id,title,body,created_at,read_at', { count: 'exact' })
        .eq('recipient_id', user.id).order('id').range(from, to)),
      collect((from, to) => supabase.from('resource_favorites')
        .select('resource_id,resources(name),created_at', { count: 'exact' })
        .eq('user_id', user.id).order('resource_id').range(from, to)),
      supabase.rpc('research_hub', {p_action:'export', p_data:{}}),
    ])
    if (profile.error || preferences.error || research.error || !research.data) throw new Error('Unable to read profile.')
    const exportedAt = new Date().toISOString()
    return Response.json({
      exportedAt,
      account: { id: user.id, email: user.email, createdAt: user.created_at },
      profile: profile.data,
      memberships,
      bookings,
      notifications,
      notificationPreferences: preferences.data,
      savedResources: saved,
      research: research.data,
    }, {
      headers: {
        ...headers,
        'Content-Disposition': `attachment; filename="resourcehub-${exportedAt.slice(0, 10)}.json"`,
      },
    })
  } catch {
    return Response.json({ error: 'Your download could not be prepared. Return to your profile and try again.' },
      { headers, status: 503 })
  }
}
