export const WORKSPACE_ROLE = {
  student: 'student',
  resource_manager: 'resource_owner',
  institution_admin: 'institution_admin',
} as const

export type WorkspaceId = keyof typeof WORKSPACE_ROLE
export type WorkspaceAccessStatus = 'authorized' | 'pending' | 'rejected' | 'denied'

export interface MembershipAccessRow {
  institution_id: string
  status: string
  requested_role: string | null
  institution_membership_roles: { role: string }[]
}

// The caller filters out inactive institutions before evaluating these rows.
export function resolveWorkspaceAccess(
  memberships: MembershipAccessRow[],
  workspace: WorkspaceId,
): { status: WorkspaceAccessStatus; institutionIds: string[] } {
  const role = WORKSPACE_ROLE[workspace]
  const institutionIds = memberships
    .filter((membership) =>
      membership.status === 'active' &&
      membership.institution_membership_roles.some((grant) => grant.role === role || (workspace === 'student' && grant.role === 'visitor')),
    )
    .map((membership) => membership.institution_id)
    .sort()
  if (institutionIds.length) return { status: 'authorized', institutionIds }

  if (workspace !== 'institution_admin') {
    for (const status of ['pending', 'rejected'] as const) {
      if (memberships.some((row) => row.status === status && row.requested_role === role)) {
        return { status, institutionIds }
      }
    }
  }
  return { status: 'denied', institutionIds }
}

export function isWorkspace(value: unknown): value is WorkspaceId {
  return typeof value === 'string' && Object.hasOwn(WORKSPACE_ROLE, value)
}

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

export function workspaceDestination(workspace: WorkspaceId, resource: unknown) {
  if (workspace === 'institution_admin') return '/institution/dashboard'
  if (workspace === 'resource_manager') return '/owner/dashboard'
  return isUuid(resource) ? `/student/explore/${resource}` : '/student/dashboard'
}

// Preferences only select among current grants. Always fetch active institutions first.
export function selectWorkspace(
  memberships: MembershipAccessRow[],
  options: { preferred?: unknown; resource?: unknown } = {},
) {
  const available = authorizedWorkspaces(memberships)
  if (isUuid(options.resource) && available.includes('student')) return 'student'
  if (isWorkspace(options.preferred) && available.includes(options.preferred)) return options.preferred
  return available.length === 1 ? available[0] : null
}

export function withResource(path: string, resource: unknown) {
  if (!isUuid(resource)) return path
  return path + (path.includes('?') ? '&' : '?') + 'resource=' + resource
}

export function authorizedWorkspaces(memberships: MembershipAccessRow[]) {
  return (Object.keys(WORKSPACE_ROLE) as WorkspaceId[]).filter(
    (workspace) => resolveWorkspaceAccess(memberships, workspace).status === 'authorized',
  )
}

// This controls presentation only. Never use the navigation preference as a grant.
export function navigationContext(
  memberships: (MembershipAccessRow & { institutions: { name: string; staff_mfa_required: boolean } })[],
  options: { preferred?: string; adminCampus?: string; enrolled: boolean },
) {
  const preferred: WorkspaceId = options.preferred === 'owner' ? 'resource_manager' :
    options.preferred === 'institution' ? 'institution_admin' : 'student'
  const order = [preferred, ...Object.keys(WORKSPACE_ROLE).filter(id => id !== preferred)] as WorkspaceId[]
  for (const workspace of order) {
    const { institutionIds } = resolveWorkspaceAccess(memberships, workspace)
    if (!institutionIds.length) continue
    const campus = workspace === 'institution_admin' && options.adminCampus && institutionIds.includes(options.adminCampus)
      ? options.adminCampus : institutionIds[0]
    const institution = memberships.find(row => row.institution_id === campus)?.institutions
    if (!options.enrolled && (
      (workspace === 'resource_manager' && memberships.some(row =>
        institutionIds.includes(row.institution_id) && row.institutions.staff_mfa_required)) ||
      (workspace === 'institution_admin' && institution?.staff_mfa_required)
    )) continue
    const role = { student: 'student', institution_admin: 'institution', resource_manager: 'owner' } as const
    return { role: role[workspace], institutionName: institution?.name }
  }
  return { role: 'personal' as const, institutionName: undefined }
}
