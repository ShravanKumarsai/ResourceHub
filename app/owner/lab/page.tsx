import { RouteLink as Link } from '@/components/ui/route-link'
import { NativeSelect } from '@/components/ui/native-select'
import { PageHeader } from '@/components/page-header'
import { buttonVariants } from '@/components/ui/button'
import { LabControls, type LabData } from '@/components/owner/lab-controls'
import { requireWorkspaceRole } from '@/lib/auth/workspace'
import { listOwnedResources } from '@/lib/resources/queries'

export const metadata = { title: 'Lab operations' }

export default async function Lab({ searchParams }: { searchParams: Promise<{ resource?: string }> }) {
  const [{ supabase }, params, owned] = await Promise.all([requireWorkspaceRole('resource_manager'), searchParams, listOwnedResources()])
  const units = owned.filter(item => !item.archivedAt)
  const unit = params.resource ? units.find(item => item.id === params.resource) : units[0]
  const dashboard = unit && await supabase.rpc('lab_operations', { p_action: 'dashboard', p_data: { resource: unit.id } })
  return <div className="space-y-5">
    <PageHeader title="Lab operations" description="Manage physical units, plan inspections and recover unused time." />
    {!!units.length && <form action="/owner/lab" className="flex flex-wrap items-end gap-3">
      <label className="grid min-w-0 flex-1 basis-56 gap-2 text-sm font-medium">Resource
        <NativeSelect name="resource" required defaultValue={unit?.id ?? ''} key={unit?.id} className="h-11">
          {!unit && <option value="">Choose resource</option>}
          {units.map(item => <option value={item.id} key={item.id}>{item.name} · {item.location} · {item.institution}</option>)}
        </NativeSelect>
      </label>
      <button className={buttonVariants({ variant: 'outline' })}>View unit</button>
      {unit && <Link className={buttonVariants({ variant: 'link' })} href={'/owner/resources/' + unit.id}>Resource settings</Link>}
    </form>}
    {!unit ? <Link className="text-link underline" href="/owner/resources">Choose or create a resource</Link> :
      !dashboard?.data ? <p role="alert">Refresh to load the latest lab settings.</p> :
      <LabControls key={unit.id} resource={unit.id} data={dashboard.data as LabData} />}
  </div>
}
