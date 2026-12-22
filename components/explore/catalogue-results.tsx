import { ResourceCatalogue } from '@/components/explore/resource-catalogue'
import { listListedResources, listMyFavoriteResourceIds } from '@/lib/resources/queries'
import { getOptionalSupabaseConfig } from '@/lib/supabase/config'

export async function CatalogueResults({ student = false }: { student?: boolean }) {
  const [resources, savedResourceIds] = getOptionalSupabaseConfig()
    ? await Promise.all([
        listListedResources().catch(() => null),
        listMyFavoriteResourceIds().catch(() => null),
      ])
    : [null, null]

  return (
    <ResourceCatalogue
      basePath={student ? '/student/explore' : '/resources'}
      resources={resources}
      savedResourceIds={savedResourceIds}
    />
  )
}
