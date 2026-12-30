import 'server-only'
import { requireInstitutionAdmin } from '@/lib/auth/institution-admin'
import type { AdminData } from './model'

export async function accessContext() {
  // requireInstitutionAdmin checks the session's AAL2 claim for enrolled users.
  const session = await requireInstitutionAdmin()
  const verified = session.user.factors?.some(f => f.factor_type === 'totp' && f.status === 'verified')
  return verified ? session : null
}

export async function adminData({ supabase, institution }: NonNullable<Awaited<ReturnType<typeof accessContext>>>, view = 'requests', page = 1, id?: string) {
  const { data, error } = await supabase.rpc('case_workflow', {
    p_action: 'admin', p_data: { institution_id: institution.id, view, page, id },
  })
  return error || !data ? null : data as AdminData
}
