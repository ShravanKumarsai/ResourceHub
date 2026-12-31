import 'server-only'
import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspaceRole } from '@/lib/auth/workspace'
import type { CampusResource, Directory, OwnerAccess } from './campus'

export const getDirectory = cache(async (): Promise<Directory> => {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('campus_access', { p_action: 'directory', p_data: {} })
  if (error || !data) throw new Error('University directory unavailable')
  return data as unknown as Directory
})

export const getCampusResources = cache(async (institution?: string, includeResearch = false): Promise<CampusResource[]> => {
  const supabase = await createClient()
  const rows: CampusResource[] = []
  do {
    let query = supabase.from('resources')
      .select('id, name, institution_id, category, location, hourly_rate, availability, under_repair, training, institutions!inner(is_active)' + (includeResearch ? ', description, use_cases, highlights' : ''), { count: 'exact' })
      .eq('listed', true).is('archived_at', null).eq('institutions.is_active', true)
    if (institution) query = query.eq('institution_id', institution)
    const { data, error, count } = await query.order('name').order('id').range(rows.length, rows.length + 249)
      .overrideTypes<CampusResource[], { merge: false }>()
    if (error) throw new Error('Equipment listings unavailable')
    if (!data?.length) break
    rows.push(...data)
    if (rows.length >= (count ?? rows.length)) break
  } while (true)
  return rows
})

type OwnedLabel = { id: string; name: string; location: string; listed: boolean }
type OwnerPage = Pick<OwnerAccess, 'policies' | 'totals'> & {
  count: number
  resources: OwnedLabel[]
  resource: (OwnedLabel & { institutionId: string; institution: string; hourlyRate: number }) | null
  directory: Directory
}

export const getOwnerAccess = cache(async (page: number, q: string, resource?: string): Promise<OwnerPage> => {
  const { supabase } = await requireWorkspaceRole('resource_manager')
  const [result, listing] = await Promise.all([
    supabase.rpc('case_workflow', { p_action: 'owner', p_data: { page, q, resource_id: resource } }),
    supabase.rpc('case_workflow', { p_action: 'directory', p_data: {} }),
  ])
  if (!listing.data || !result.data) throw new Error('Manager access settings unavailable')
  return { ...result.data as unknown as Omit<OwnerPage, 'directory'>, directory: listing.data as unknown as Directory }
})

export const getResearchDirectory = cache(async () => {
  const { data, error } = await (await createClient()).rpc('research_directory', {})
  if (error || !data) throw new Error('Research directory unavailable')
  return data as unknown as import('./research').ResearchDirectory
})
