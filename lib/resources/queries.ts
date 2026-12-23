import 'server-only'
import { cache } from 'react'
import { interpretSearch, readFilters, type Filters, type SearchPage } from './catalogue'
import { isResourceId, shortlistIds } from './resource-id'
import { isMissingAuthSession, requireAuthenticatedUser } from '@/lib/auth/server'
import { requireWorkspaceRole } from '@/lib/auth/workspace'
import { createClient } from '@/lib/supabase/server'
import type { Database } from '@/lib/supabase/database.types'
import type { Resource, ResourceOwnerMembership, Spec } from '@/lib/types'

type ResourceRow = Database['public']['Tables']['resources']['Row']
type ResourceListingRow = Pick<
  ResourceRow,
  | 'id'
  | 'institution_id'
  | 'owner_name'
  | 'name'
  | 'category'
  | 'location'
  | 'description'
  | 'image_path'
  | 'specifications'
  | 'highlights'
  | 'availability'
  | 'hourly_rate'
  | 'max_duration_hours'
  | 'approval_mode'
  | 'eligibility'
  | 'training'
  | 'safety'
  | 'use_cases'
  | 'instructions'
  | 'listed'
> &
  Partial<Pick<ResourceRow, 'owner_membership_id' | 'owner_user_id' | 'archived_at'>> & {
    institutions?: { name: string }
  }

const PUBLIC_RESOURCE_COLUMNS =
  'id, institution_id, owner_name, name, category, location, description, image_path, specifications, highlights, availability, hourly_rate, max_duration_hours, approval_mode, eligibility, training, safety, use_cases, instructions, listed, institutions!inner(name)' as const

function normalizeCategoryValue(value: string) {
  return value.replace(/\s+/g, ' ').trim()
}

function toSpecs(value: ResourceRow['specifications']): Spec[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (
      typeof item === 'object' &&
      item !== null &&
      !Array.isArray(item) &&
      typeof item.label === 'string' &&
      typeof item.value === 'string'
    ) {
      return [{ label: item.label, value: item.value }]
    }
    return []
  })
}

async function mapResources(rows: ResourceListingRow[], supabase: Awaited<ReturnType<typeof createClient>>) {
  const institutionIds = [...new Set(rows.filter((r) => !r.institutions).map((row) => row.institution_id))]
  const institutionsResult = institutionIds.length
    ? await supabase.from('institutions').select('id, name').in('id', institutionIds)
    : { data: [], error: null }

  if (institutionsResult.error) throw institutionsResult.error
  const institutionNames = new Map(
    (institutionsResult.data ?? []).map((institution) => [institution.id, institution.name]),
  )

  return rows.map<Resource>((row) => {
    const institution = row.institutions?.name ?? institutionNames.get(row.institution_id)
    if (!institution) {
      throw new Error('Could not resolve the institution for a listed resource.')
    }

    return {
      id: row.id,
      institutionId: row.institution_id,
      ownerMembershipId: row.owner_membership_id,
      ownerId: row.owner_user_id,
      ownerName: row.owner_name,
      archivedAt: row.archived_at,
      name: row.name,
      category: normalizeCategoryValue(row.category),
      institution: institution.trim().toLowerCase() === 'your institution name'
        ? 'Institution name pending' : institution,
      location: row.location,
      description: row.description,
      imagePath: row.image_path,
      image: row.image_path?.startsWith(`${row.id}/`) && !/[\\?#%]|\.\./.test(row.image_path)
        ? supabase.storage.from('resource-images').getPublicUrl(row.image_path).data.publicUrl
        : '',
      specs: toSpecs(row.specifications),
      highlights: row.highlights,
      availability: row.availability as Resource['availability'],
      hourlyRate: Number(row.hourly_rate),
      maxDurationHours: row.max_duration_hours,
      approval: row.approval_mode === 'automatic' ? 'Automatic confirmation' : 'Owner approval',
      eligibility: row.eligibility,
      training: row.training,
      safety: row.safety,
      useCases: row.use_cases,
      instructions: row.instructions,
      listed: row.listed,
    }
  })
}

// Supabase caps each response. Page with a stable tie-breaker to keep the search
// index complete even when a project's row cap is smaller than our batch size.
async function readPages<T>(
  read: (from: number, to: number) => PromiseLike<{
    data: T[] | null
    error: unknown
    count: number | null
  }>,
  limit?: number,
) {
  const rows: T[] = []
  let total = limit ?? Infinity
  while (rows.length < total) {
    const batch = await read(rows.length, Math.min(rows.length + 250, total) - 1)
    if (batch.error) throw batch.error
    if (!batch.data?.length) break
    rows.push(...batch.data)
    total = Math.min(total, batch.count ?? rows.length)
  }
  return rows
}

export async function listListedResources(limit?: number) {
  const supabase = await createClient()
  const rows = await readPages((from, to) =>
    supabase
      .from('resources')
      .select(PUBLIC_RESOURCE_COLUMNS, { count: limit === undefined ? 'exact' : undefined })
      .eq('listed', true)
      .eq('institutions.is_active', true)
      .order('created_at', { ascending: false })
      .order('id')
      .range(from, to)
      .overrideTypes<ResourceListingRow[], { merge: false }>(),
    limit,
  )
  return mapResources(rows, supabase)
}

export const getListedResource = cache(async (id: string) => {
  if (!isResourceId(id)) return null
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('resources')
    .select(PUBLIC_RESOURCE_COLUMNS)
    .eq('id', id)
    .eq('listed', true)
    .eq('institutions.is_active', true)
    .maybeSingle()
    .overrideTypes<ResourceListingRow | null, { merge: false }>()

  if (error) throw error
  if (!data) return null
  return (await mapResources([data], supabase))[0]
})

export async function listOwnedResources() {
  const { supabase, user } = await requireWorkspaceRole('resource_manager')
  const { data, error } = await supabase
    .from('resources')
    .select('*')
    .eq('owner_user_id', user.id)
    .order('created_at', { ascending: false })

  if (error) throw error
  return mapResources(data ?? [], supabase)
}

export async function getResourceViewer() {
  const supabase = await createClient()
  try {
    const { data, error } = await supabase.auth.getUser()
    if (error) throw error
    return { supabase, user: data.user }
  } catch (error) {
    if (isMissingAuthSession(error)) return { supabase, user: null }
    throw error
  }
}

export async function listMyFavoriteResourceIds(ids?: string[]) {
  if (ids && !ids.length) return []
  const { supabase, user } = await getResourceViewer()
  if (!user) return []

  if (ids) {
    const {data, error} = await supabase.from('resource_favorites')
      .select('resource_id').eq('user_id', user.id).in('resource_id', ids)
    if (error) throw error
    return data.map(row => row.resource_id)
  }
  const rows = await readPages((from, to) =>
    supabase
      .from('resource_favorites')
      .select('resource_id', { count: 'exact' })
      .eq('user_id', user.id)
      .order('resource_id')
      .range(from, to),
  )
  return rows.map((favorite) => favorite.resource_id)
}

export async function resourceAccess(resource: Resource) {
  const { supabase, user } = await getResourceViewer()
  if (!user) return { saved: false, canBook: false, signedIn: false }

  const [favorite, membership] = await Promise.all([
    supabase
      .from('resource_favorites')
      .select('resource_id')
      .eq('user_id', user.id)
      .eq('resource_id', resource.id)
      .maybeSingle(),
    supabase
      .from('institution_memberships')
      .select('id, institution_membership_roles!inner(role)')
      .eq('user_id', user.id)
      .eq('institution_id', resource.institutionId!)
      .eq('status', 'active')
      .eq('institution_membership_roles.role', 'student')
      .limit(1),
  ])
  return {
    saved: favorite.error ? null : Boolean(favorite.data),
    canBook: membership.error ? null : !!membership.data.length,
    signedIn: true,
  }
}

export async function listMySavedResources() {
  const { supabase, user } = await requireAuthenticatedUser()
  const rows = await readPages((from, to) =>
    supabase
      .from('resources')
      .select(`${PUBLIC_RESOURCE_COLUMNS}, resource_favorites!inner(user_id)`, { count: 'exact' })
      .eq('resource_favorites.user_id', user.id)
      .eq('listed', true)
      .eq('institutions.is_active', true)
      .order('created_at', { ascending: false })
      .order('id')
      .range(from, to)
      .overrideTypes<ResourceListingRow[], { merge: false }>(),
  )
  return mapResources(rows, supabase)
}

export async function getOwnedResource(id: string) {
  const { supabase, user } = await requireWorkspaceRole('resource_manager')
  if (!isResourceId(id)) return null
  const { data, error } = await supabase
    .from('resources')
    .select('*')
    .eq('id', id)
    .eq('owner_user_id', user.id)
    .maybeSingle()

  if (error) throw error
  if (!data) return null
  return (await mapResources([data], supabase))[0]
}

export async function listResourceOwnerMemberships(): Promise<ResourceOwnerMembership[]> {
  const { supabase, user } = await requireWorkspaceRole('resource_manager')
  const membershipsResult = await supabase
    .from('institution_memberships')
    .select('id, institution_id')
    .eq('user_id', user.id)
    .eq('status', 'active')

  if (membershipsResult.error) throw membershipsResult.error
  const memberships = membershipsResult.data ?? []
  if (!memberships.length) return []

  const rolesResult = await supabase
    .from('institution_membership_roles')
    .select('membership_id')
    .in('membership_id', memberships.map((membership) => membership.id))
    .eq('role', 'resource_owner')

  if (rolesResult.error) throw rolesResult.error
  const ownerMembershipIds = new Set((rolesResult.data ?? []).map((role) => role.membership_id))
  const ownerMemberships = memberships.filter((membership) => ownerMembershipIds.has(membership.id))
  const institutionIds = [...new Set(ownerMemberships.map((membership) => membership.institution_id))]
  if (!institutionIds.length) return []

  const institutionsResult = await supabase
    .from('institutions')
    .select('id, name')
    .in('id', institutionIds)
    .eq('is_active', true)

  if (institutionsResult.error) throw institutionsResult.error
  const institutionNames = new Map(
    (institutionsResult.data ?? []).map((institution) => [institution.id, institution.name]),
  )

  return ownerMemberships.flatMap((membership) => {
    const institutionName = institutionNames.get(membership.institution_id)
    return institutionName
      ? [{ id: membership.id, institutionId: membership.institution_id, institutionName }]
      : []
  })
}

export async function listResourceCategories(): Promise<string[]> {
  const { supabase, user } = await requireWorkspaceRole('resource_manager')
  const membershipsResult = await supabase
    .from('institution_memberships')
    .select('institution_id')
    .eq('user_id', user.id)
    .eq('status', 'active')

  if (membershipsResult.error) throw membershipsResult.error
  const institutionIds = [...new Set((membershipsResult.data ?? []).map((item) => item.institution_id))]
  if (!institutionIds.length) return []

  const { data, error } = await supabase
    .from('resources')
    .select('category')
    .in('institution_id', institutionIds)

  if (error) throw error

  const uniqueCategories = new Map<string, string>()
  for (const row of data ?? []) {
    const value = normalizeCategoryValue(row.category ?? '')
    if (!value) continue
    const key = value.toLowerCase()
    if (!uniqueCategories.has(key)) uniqueCategories.set(key, value)
  }

  return [...uniqueCategories.values()].sort((a, b) => a.localeCompare(b))
}


type CatalogueRow = Omit<ResourceListingRow, 'owner_name' | 'description' | 'instructions' | 'use_cases'>

export async function getCataloguePage(filters: Filters) {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('search_resource_catalogue', {
    filters: { ...interpretSearch(filters) },
  })
  if (error || !data) throw error ?? new Error('Missing catalogue response')
  const { rows, ...page } = data as unknown as SearchPage & { rows: CatalogueRow[] }
  const resources = await mapResources(rows.map(row => ({
    ...row, owner_name: '', description: '', instructions: [], use_cases: [],
  })), supabase)
  return { ...page, resources }
}

// Share a single request between the hero, categories and latest cards.
export const getLandingInventory = cache(() => getCataloguePage(readFilters(new URLSearchParams())).catch(() => null))

export async function getPublicShortlist(items: string[], supabase: Awaited<ReturnType<typeof createClient>>) {
  const ids = shortlistIds(items)
  if (!ids.length) return []
  const { data, error } = await supabase.from('resources').select(PUBLIC_RESOURCE_COLUMNS)
    .in('id', ids).eq('listed', true).is('archived_at', null).eq('institutions.is_active', true)
    .overrideTypes<ResourceListingRow[], { merge: false }>()
  if (error) throw error
  const resources = await mapResources(data, supabase)
  return resources.sort((a,b) => ids.indexOf(a.id)-ids.indexOf(b.id))
}

export async function getRecentResources(items: string[]) {
  const ids = shortlistIds(items)
  const supabase = await createClient()
  const recent = await getPublicShortlist(ids, supabase)
  const first = recent[0]
  if (!first) return { recent: [], suggestions: [] }
  const related = await supabase.from('resources').select(PUBLIC_RESOURCE_COLUMNS)
    .eq('listed', true).is('archived_at', null).eq('institutions.is_active', true)
    .eq('category', first.category).neq('availability','unavailable')
    .not('id', 'in', '('+ids.join(',')+')')
    .order('created_at', {ascending:false}).limit(3)
    .overrideTypes<ResourceListingRow[], { merge: false }>()
  const suggestions = await mapResources(related.data ?? [], supabase)
  return { recent, suggestions }
}
