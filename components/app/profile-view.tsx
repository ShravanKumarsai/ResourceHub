import { campusName } from '@/lib/auth/campus'
import { AccountPrivacy } from '@/components/app/account-privacy'
import { AccountSecurity } from '@/components/auth/account-security'
import { ProfileEditor } from '@/components/app/profile-editor'
import { requireInstitutionAdmin } from '@/lib/auth/institution-admin'
import { requireWorkspaceRole } from '@/lib/auth/workspace'
import { resolveDisplayName } from '@/lib/identity'
import { ROLE_LABEL } from '@/lib/nav'
import { logSupabaseError } from '@/lib/supabase/dev-error'
import type { Role } from '@/lib/types'

const MEMBERSHIP_ROLE_LABEL: Record<string, string> = {
  student: 'Student / researcher',
  resource_owner: 'Equipment manager',
  institution_admin: 'Institution admin',
}

interface MembershipRow {
  id: string
  status: string
  institutions: { name: string } | { name: string }[] | null
  institution_membership_roles: { role: string }[]
}

function countOrDash(result: { count: number | null; error: unknown }) {
  return result.error ? '—' : (result.count ?? 0)
}

export async function ProfileView({ role }: { role: Role }) {
  const { supabase, user, institution } =
    role === 'institution'
      ? await requireInstitutionAdmin()
      : { ...(await requireWorkspaceRole(role === 'student' ? 'student' : 'resource_manager')), institution: null }

  const [profileResult, membershipsResult, statResults] = await Promise.all([
    supabase.from('profiles').select('display_name, title, department').eq('id', user.id).maybeSingle(),
    supabase
      .from('institution_memberships')
      .select('id, status, institutions(name), institution_membership_roles(role)')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false }),
    loadStats(),
  ])

  async function loadStats() {
    if (role === 'student') {
      const [total, approved, incidents, lateReturns] = await Promise.all([
        supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('requester_user_id', user.id),
        supabase
          .from('bookings')
          .select('id', { count: 'exact', head: true })
          .eq('requester_user_id', user.id)
          .eq('status', 'approved'),
        supabase.from('incidents').select('id', { count: 'exact', head: true }).eq('reporter_user_id', user.id),
        supabase.rpc('get_my_late_return_summary'),
      ])
      if (lateReturns.error) {
        logSupabaseError('Loading profile late-return summary failed', lateReturns.error)
      }
      return { total, approved, incidents, lateReturns }
    }
    if (role === 'owner') {
      const resources = await supabase
        .from('resources')
        .select('id', { count: 'exact', head: true })
        .eq('owner_user_id', user.id)
      return { resources }
    }
    const [active, pending] = await Promise.all([
      supabase
        .from('institution_memberships')
        .select('id', { count: 'exact', head: true })
        .eq('institution_id', institution!.id)
        .eq('status', 'active'),
      supabase
        .from('institution_memberships')
        .select('id', { count: 'exact', head: true })
        .eq('institution_id', institution!.id)
        .eq('status', 'pending'),
    ])
    return { active, pending }
  }

  const profile = profileResult.data
  const memberships = (membershipsResult.data ?? []) as unknown as MembershipRow[]
  const requests = memberships.length ? await supabase.from('account_requests')
    .select('id,membership_id,status,kind,updated_at').in('membership_id', memberships.map(row => row.id))
    .order('updated_at', { ascending: false }).limit(100) : {data: [],error:null}
  const activeMembership = memberships.find((membership) => membership.status === 'active')
  const embedded = activeMembership?.institutions
  const membershipInstitutionName = Array.isArray(embedded) ? embedded[0]?.name : embedded?.name
  const institutionName = institution || membershipInstitutionName ? campusName(institution?.name ?? membershipInstitutionName) : 'Not linked'
  const roleNames = (activeMembership?.institution_membership_roles ?? []).map(
    (membershipRole) => MEMBERSHIP_ROLE_LABEL[membershipRole.role] ?? membershipRole.role,
  )

  const fallbackName = resolveDisplayName({
    metadata: user.user_metadata,
    email: user.email,
  })

  let statCards: Array<{ label: string; value: number | string; hint: string }>
  if (role === 'student') {
    const stats = statResults as Awaited<ReturnType<typeof loadStats>> & {
      total: { count: number | null; error: unknown }
      approved: { count: number | null; error: unknown }
      incidents: { count: number | null; error: unknown }
      lateReturns: {
        data: {
          institution_id: string
          institution_name: string
          late_flag_count: number
          late_flag_threshold: number
        }[] | null
        error: unknown
      }
    }
    statCards = [
      { label: 'Bookings made', value: countOrDash(stats.total), hint: 'Across your activity' },
      { label: 'Approved', value: countOrDash(stats.approved), hint: 'Confirmed sessions' },
      { label: 'Incidents', value: countOrDash(stats.incidents), hint: 'Logged to date' },
      ...(stats.lateReturns.error
        ? [{
            label: 'Late returns',
            value: '—',
            hint: 'Late-return counts could not be loaded',
          }]
        : (stats.lateReturns.data ?? []).map((item) => ({
            label: `Late returns · ${item.institution_name}`,
            value: `${item.late_flag_count} / ${item.late_flag_threshold}`,
            hint: item.late_flag_count >= item.late_flag_threshold
              ? 'Late-return threshold reached'
              : 'Institution threshold',
          }))),
    ]
  } else if (role === 'owner') {
    const stats = statResults as { resources: { count: number | null; error: unknown } }
    statCards = [
      { label: 'Resources', value: countOrDash(stats.resources), hint: 'Managed in your workspace' },
      { label: 'Status', value: activeMembership ? 'Active' : 'Pending', hint: 'Current membership state' },
      { label: 'Institution', value: institutionName, hint: 'Primary organisation' },
    ]
  } else {
    const stats = statResults as {
      active: { count: number | null; error: unknown }
      pending: { count: number | null; error: unknown }
    }
    statCards = [
      { label: 'Active members', value: countOrDash(stats.active), hint: 'In your institution' },
      { label: 'Pending requests', value: countOrDash(stats.pending), hint: 'Awaiting review' },
      { label: 'Institution', value: institutionName, hint: 'Primary organisation' },
    ]
  }

  const accountRows: Array<[string, string]> = [
    ['Full name', profile?.display_name?.trim() || fallbackName],
    ['Email', user.email ?? 'Unknown'],
    ['Role', ROLE_LABEL[role]],
    ['Title', profile?.title ?? 'Not set'],
    ['Institution', institutionName],
    ['Department', profile?.department ?? 'Not set'],
  ]

  const otherWorkspace = { label: 'Manage workspaces', href: '/auth/status' }

  return (
    <>
      <ProfileEditor
        userEmail={user.email ?? ''}
        initialProfile={{
          display_name: profile?.display_name ?? null,
          title: profile?.title ?? null,
          department: profile?.department ?? null,
        }}
        fallbackName={fallbackName}
        roleLabel={ROLE_LABEL[role]}
        institutionName={institutionName}
        roleNames={roleNames}
        statCards={statCards}
        accountRows={accountRows}
        otherWorkspace={otherWorkspace}
      />
      <AccountSecurity
        canEnroll={role !== 'student' || process.env.RESOURCEHUB_TOTP_ENROLLMENT === 'true'}
        factors={(user.factors ?? [])
          .filter(factor => factor.factor_type === 'totp' && factor.status === 'verified')
          .map(factor => factor.id)}
      />
      <AccountPrivacy requests={requests.error ? null : requests.data} campuses={memberships.map(row => ({
        id: row.id, name: campusName(Array.isArray(row.institutions) ? row.institutions[0]?.name : row.institutions?.name),
      }))} />
    </>
  )
}
