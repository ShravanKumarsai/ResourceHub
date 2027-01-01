import test from 'node:test'
import assert from 'node:assert/strict'
import { navigationContext, isWorkspace, resolveWorkspaceAccess, workspaceDestination } from './access.ts'

function membership(institution_id, status, requested_role, role) {
  return {
    institution_id, status, requested_role,
    institution_membership_roles: role ? [{ role }] : [],
  }
}

test('only active, granted roles authorize access in the matching institutions', () => {
  const memberships = [
    membership('c', 'active', 'student', 'student'),
    membership('b', 'active', 'student', 'resource_owner'),
    membership('a', 'active', null, 'student'),
    membership('s', 'suspended', 'student', 'student'),
    membership('r', 'rejected', 'student', null),
    membership('p', 'pending', 'student', null),
  ]
  assert.deepEqual(resolveWorkspaceAccess(memberships, 'student'), {
    status: 'authorized', institutionIds: ['a', 'c'],
  })
  assert.deepEqual(resolveWorkspaceAccess(memberships, 'resource_manager'), {
    status: 'authorized', institutionIds: ['b'],
  })
  assert.deepEqual(resolveWorkspaceAccess(memberships, 'institution_admin'), {
    status: 'denied', institutionIds: [],
  })
})

test('requests do not grant roles and a pending request takes precedence over rejection', () => {
  const memberships = [
    membership('r', 'rejected', 'student', null),
    membership('p', 'pending', 'student', 'student'),
    membership('a', 'active', 'institution_admin', null),
  ]
  assert.deepEqual(resolveWorkspaceAccess(memberships, 'student'), {
    status: 'pending', institutionIds: [],
  })
  assert.equal(resolveWorkspaceAccess(memberships, 'institution_admin').status, 'denied')
  assert.equal(resolveWorkspaceAccess(memberships.slice(0, 1), 'student').status, 'rejected')
})

test('login destinations are closed to arbitrary paths and repeated parameters', () => {
  const resource = '2e06582d-d9a1-4df0-b8bb-0566dcd51019'
  assert.ok(isWorkspace('student'))
  for (const value of ['constructor', '__proto__', ['student'], '/admin', undefined]) {
    assert.equal(isWorkspace(value), false)
  }
  assert.equal(workspaceDestination('student', resource), `/student/explore/${resource}`)
  for (const value of [[resource], '//invalid.test', resource + '/other', undefined]) {
    assert.equal(workspaceDestination('student', value), '/student/dashboard')
  }
  assert.equal(workspaceDestination('resource_manager', resource), '/owner/dashboard')
  assert.equal(workspaceDestination('institution_admin', resource), '/institution/dashboard')
})

test('workspace selection only resumes currently granted roles and prioritizes a valid equipment link', async () => {
  const { selectWorkspace, withResource } = await import('./access.ts')
  const manager = membership('one', 'active', 'resource_owner', 'resource_owner')
  const student = membership('two', 'active', 'student', 'student')
  const resource = '2e06582d-d9a1-4df0-b8bb-0566dcd51019'
  assert.equal(selectWorkspace([]), null)
  assert.equal(selectWorkspace([manager], { preferred: 'student' }), 'resource_manager')
  assert.equal(selectWorkspace([manager, student]), null)
  assert.equal(selectWorkspace([manager, student], { preferred: 'institution_admin' }), null)
  assert.equal(selectWorkspace([manager, student], { preferred: 'resource_manager' }), 'resource_manager')
  assert.equal(selectWorkspace([manager, student], { preferred: 'resource_manager', resource }), 'student')
  assert.equal(withResource('/register', resource), `/register?resource=${resource}`)
  assert.equal(withResource('/login', '//example.com'), '/login')
  assert.equal(withResource('/auth/status?setup=requested', resource), `/auth/status?setup=requested&resource=${resource}`)
})

test('a visitor can access their borrowing workspace but never staff tools', () => {
  const grants = [membership('host', 'active', null, 'visitor'), membership('old', 'revoked', null, 'visitor')]
  assert.deepEqual(resolveWorkspaceAccess(grants, 'student').institutionIds, ['host'])
  assert.equal(resolveWorkspaceAccess(grants, 'resource_manager').status, 'denied')
  assert.equal(resolveWorkspaceAccess(grants, 'institution_admin').status, 'denied')
})

test('shared navigation only selects active grants and respects staff enrollment policy', () => {
  const row = (id, role, required = false, status = 'active') => ({
    ...membership(id, status, role, role),
    institutions: { name: 'Campus ' + id, staff_mfa_required: required },
  })
  const pending = row('a', 'institution_admin', false, 'pending')
  const options = { preferred: 'institution', enrolled: false }
  assert.equal(navigationContext([pending], options).role, 'personal')
  assert.equal(navigationContext([pending, row('v', 'visitor')], options).role, 'student')
  const staff = [row('b', 'resource_owner', true), row('c', 'student')]
  assert.equal(navigationContext(staff, { preferred: 'owner', enrolled: false }).role, 'student')
  assert.equal(navigationContext(staff, { preferred: 'owner', enrolled: true }).role, 'owner')
  const admins = [row('a', 'institution_admin', true), row('b', 'institution_admin')]
  assert.equal(navigationContext(admins, options).role, 'personal')
  assert.equal(navigationContext(admins, { ...options, adminCampus: 'b' }).institutionName, 'Campus b')
  assert.equal(navigationContext(admins, { ...options, adminCampus: 'fake' }).role, 'personal')
})
