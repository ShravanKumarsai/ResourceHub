import { AssetOperations, EquipmentLabel } from '@/components/resource/asset-operations'
import { readEquipment } from '@/lib/asset-operations'
import { RouteLink as Link } from '@/components/ui/route-link'
import { SearchX } from 'lucide-react'
import { ResourceForm } from '@/components/owner/resource-form'
import { EmptyState } from '@/components/page-header'
import { buttonVariants } from '@/components/ui/button'
import type { Resource, ResourceOwnerMembership } from '@/lib/types'

export async function EditResource({
  resource,
  ownerMemberships,
  resourceCategories,
}: {
  resource: Resource | null
  ownerMemberships: ResourceOwnerMembership[]
  resourceCategories?: string[]
}) {
  if (!resource) {
    return (
      <EmptyState
        icon={SearchX}
        title="Resource not found"
        description="This resource does not exist or has been removed."
        action={
          <Link href="/owner/resources" className={buttonVariants()}>
            Back to my resources
          </Link>
        }
      />
    )
  }
  const operations = !resource.archivedAt ? await readEquipment(resource.id).catch(() => null) : null
  return <>
    {!resource.archivedAt && (
      <Link className={buttonVariants({ variant: 'outline', className: 'mb-3' })} href={`/owner/access?resource=${resource.id}`}>Access & pricing</Link>
    )}
    {resource.listed && !resource.archivedAt && <div className="mb-3"><EquipmentLabel name={resource.name} id={resource.id}/></div>}
    {operations?.manager ? <AssetOperations id={resource.id} initial={operations} owner/> : !resource.archivedAt && <p role="alert">Equipment controls are temporarily unavailable.</p>}
    <ResourceForm resource={resource} ownerMemberships={ownerMemberships} resourceCategories={resourceCategories} /></>
}
