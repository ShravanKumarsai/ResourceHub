import { ResourceCatalogue } from '@/components/explore/resource-catalogue'
import { getCataloguePage, listMyFavoriteResourceIds } from '@/lib/resources/queries'
import { readFilters } from '@/lib/resources/catalogue'
import { getOptionalSupabaseConfig } from '@/lib/supabase/config'

export type CatalogueProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export async function CatalogueResults({ student = false, searchParams }: CatalogueProps & { student?: boolean }) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(await searchParams)) {
    for (const token of Array.isArray(value) ? value : [value]) if (token) params.append(key, token)
  }
  const filters = readFilters(params)
  const result = getOptionalSupabaseConfig() ? await getCataloguePage(filters).catch(() => null) : null
  const savedResourceIds = result
    ? await listMyFavoriteResourceIds(result.resources.map(r => r.id)).catch(() => null) : null
  return (
    <ResourceCatalogue
      basePath={student ? '/student/explore' : '/resources'}
      initialFilters={filters}
      result={result}
      savedResourceIds={savedResourceIds}
    />
  )
}
