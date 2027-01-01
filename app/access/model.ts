import type { Application } from '@/app/institution/access/model'
import type { AccessIntent } from '@/lib/auth/intent'
import type { ResourcePolicy } from '@/lib/resources/campus'

export type Initial = Pick<Application, 'details'> & Partial<Pick<Application, 'institution_id' | 'home_id' | 'resource_id' | 'valid_from' | 'valid_until'>>
export type Mine = { count: number; drafts: (Initial & { kind: AccessIntent['kind']; draft_id: string; updated_at: string })[]; applications: Application[]; homes: { id: string; name: string }[]; email: string }
export const kinds = {
  student: 'Student enrollment',
  visit: 'Visiting student',
  researcher: 'Researcher access',
  institution: 'University registration',
} as const

export function applicationStage(request: Pick<Application, 'status' | 'kind' | 'valid_until' | 'valid_from'>, today: string) {
  switch (request.status) {
    case 'correction': return 'Changes requested'
    case 'pending': return request.kind === 'visit' ? 'Awaiting home endorsement' :
      request.kind === 'institution' ? 'Awaiting verification' : 'Awaiting university review'
    case 'endorsed': return 'Endorsed · awaiting host review'
    case 'approved':
      // The operator review deadline is not an expiry date for the university.
      if (request.kind === 'institution') return 'Approved'
      if (request.valid_until && request.valid_until < today) return 'Expired'
      if (request.valid_from && request.valid_from > today) return 'Approved · upcoming'
      return 'Approved'
    case 'withdrawn': return 'Withdrawn'
    case 'rejected': return 'Declined'
    case 'revoked': return 'Revoked'
  }
}

export function acceptsApplication(mode: ResourcePolicy['mode'], kind: AccessIntent['kind'], partner: boolean) {
  if (kind === 'researcher') return mode === 'external' || mode === 'restricted'
  if (kind === 'visit') return mode === 'external' || (mode === 'partners' && partner)
  return false
}

export async function validEvidence(file: File) {
  return file.type === 'application/pdf' && file.size <= 5 * 1024 * 1024 &&
    await file.slice(0, 5).text() === '%PDF-'
}

// Include only the fields reviewed for this type of application.
const fields = {
  student: ['student_id', 'department', 'year'],
  visit: ['project', 'proposal', 'funding'],
  researcher: ['project_id', 'project', 'proposal', 'affiliation', 'orcid', 'experience', 'funding'],
  institution: ['name', 'domain', 'website', 'city', 'description'],
}

export function applicationData(kind: AccessIntent['kind'], form: FormData) {
  function read(name: string) {
    const value = form.get(name)
    return typeof value === 'string' ? value.trim() : ''
  }
  const details: Record<string, string> = {}
  for (const key of fields[kind]) {
    const field = read(key)
    if (field) details[key] = key === 'domain' ? field.toLowerCase() : field
  }
  const data: Record<string, string | Record<string, string>> = { kind, details }
  if (kind !== 'institution') {
    data.institution_id = read('institution_id')
    data.valid_until = read('valid_until')
  }
  if (kind === 'visit' || kind === 'researcher') {
    data.resource_id = read('resource_id')
    data.valid_from = read('valid_from')
    if (kind === 'visit') data.home_id = read('home_id')
  }
  return data
}

export function renewalStart(validUntil: string, today: string) {
  return validUntil < today ? today : new Date(Date.parse(validUntil) + 86_400_000).toISOString().slice(0, 10)
}
