import 'server-only'
import { governance } from './governance'
import { requireInstitutionAdmin } from '@/lib/auth/institution-admin'
import { reportBuilder, reportWindow } from './report'

export async function institutionReport(days: unknown) {
  const { institution, supabase } = await requireInstitutionAdmin()
  const window = reportWindow(days)
  const builder = reportBuilder(window)

  // Query with the signed-in administrator’s client. Keep request bodies, evidence,
  // owner details, identifiers and student information out of the downloaded data.
  async function addBookings() {
    let cursor = ''
    for (;;) {
      const query = supabase.from('bookings')
        .select('id,resource_id,starts_at,ends_at,status,resources(name,location)')
        .eq('institution_id', institution.id)
        .gt('ends_at', window.from).lt('starts_at', window.until)
        .order('id').limit(500)
      if (cursor) query.gt('id', cursor)
      const { data, error } = await query.overrideTypes<
        (Parameters<typeof builder.booking>[0] & { id: string })[], { merge: false }
      >()
      if (error) throw error
      if (!data.length) break
      data.forEach(builder.booking)
      cursor = data[data.length - 1].id
    }
  }

  async function addIncidents() {
    let cursor = ''
    for (;;) {
      const query = supabase.from('incidents')
        .select('id,resource_id,status,resources(name,location)')
        .eq('institution_id', institution.id)
        .gte('created_at', window.from).lt('created_at', window.until)
        .order('id').limit(500)
      if (cursor) query.gt('id', cursor)
      const { data, error } = await query.overrideTypes<
        (Parameters<typeof builder.incident>[0] & { id: string })[], { merge: false }
      >()
      if (error) throw error
      if (!data.length) break
      data.forEach(builder.incident)
      cursor = data[data.length - 1].id
    }
  }

  try {
    const [observations] = await Promise.all([
      governance(supabase).rpc('institution_observations', {
        p_institution: institution.id, p_from: window.from, p_until: window.until,
      }),
      addBookings(), addIncidents(),
    ])
    if (observations.error || !observations.data) throw new Error('Observations unavailable')
    observations.data.assets.forEach(builder.observe)
    return { window, ...builder.summary(), ...observations.data }
  } catch {
    // Never return a partial report as a complete set of totals.
    console.error('Unable to load institution usage report')
    return null
  }
}
