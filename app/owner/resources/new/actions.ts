'use server'

import { requireWorkspaceRole } from '@/lib/auth/workspace'
import { readDrafts } from '@/lib/resources/draft-csv'
import { getOwnedResource, listResourceOwnerMemberships } from '@/lib/resources/queries'
import { saveResource } from '../actions'
import type { ResourceSaveInput } from '@/lib/types'

// Retry a partially completed file without replacing existing or archived records.
// Each new draft goes through the same validation and membership checks as the editor.
async function createDraft(input: ResourceSaveInput) {
  const { user, supabase } = await requireWorkspaceRole('resource_manager')
  const { data, error } = await supabase.from('resources').select('id')
    .eq('owner_user_id', user.id).eq('owner_membership_id', input.ownerMembershipId)
    .eq('name', input.name).eq('location', input.location).limit(1)
  if (error) throw error
  if (data?.length) return { id: data[0].id, skipped: true }
  const saved = await saveResource({ ...input, listed: false, hasNewImage: false })
  return { id: saved.id, skipped: false }
}

export async function duplicateDraft(id: string) {
  const resource = await getOwnedResource(id)
  if (!resource?.ownerMembershipId || resource.archivedAt) return null
  const { category, location, description, hourlyRate, maxDurationHours, specs, highlights,
    eligibility, training, safety, useCases, instructions, ownerMembershipId } = resource
  return createDraft({
    name: 'Copy of ' + resource.name.slice(0, 192).replace(/[\uD800-\uDBFF]$/, '').trim(),
    category, location, description, hourlyRate, maxDurationHours, specs, highlights,
    eligibility, training, safety, useCases, instructions, ownerMembershipId,
    availability: 'unavailable', approval: 'Owner approval', listed: false, hasNewImage: false,
  })
}

export async function importDrafts(csv: string, ownerMembershipId: string) {
  const memberships = await listResourceOwnerMemberships()
  if (!memberships.some(m => m.id === ownerMembershipId)) throw new Error('Invalid membership.')
  const rows = readDrafts(csv)
  let created = 0
  let skipped = 0
  for (const row of rows) {
    const result = await createDraft({
      ...row, ownerMembershipId, availability: 'unavailable', hourlyRate: 0, maxDurationHours: 4,
      approval: 'Owner approval', specs: [], highlights: [], eligibility: [], training: [],
      safety: [], useCases: [], instructions: [], listed: false, hasNewImage: false,
    })
    if (result.skipped) skipped++
    else created++
  }
  return { created, skipped }
}
