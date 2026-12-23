import { ResourceCatalogue } from '@/components/explore/resource-catalogue'
import { getCataloguePage, getResourceViewer, listMyFavoriteResourceIds } from '@/lib/resources/queries'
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
  // Start verification alongside search. The favourites query reuses this
  // request's verified viewer and remains limited to the current page.
  const [result] = getOptionalSupabaseConfig() ? await Promise.all([
    getCataloguePage(filters).catch(() => null),
    getResourceViewer().catch(() => null),
  ]) : [null]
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
