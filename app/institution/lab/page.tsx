import { PageHeader } from '@/components/page-header'
import { InspectionReviews } from '@/components/owner/lab-controls'
import { requireInstitutionAdmin } from '@/lib/auth/institution-admin'

export const metadata = { title: 'Inspection reviews' }

export default async function Lab() {
  const { supabase, institution } = await requireInstitutionAdmin()
  const { data, error } = await supabase.rpc('lab_operations', { p_action: 'inspections', p_data: { campus: institution.id } })
  return <div className="space-y-5">
    <PageHeader title="Inspection reviews" description="Verify the asset and service evidence before extending clearance. Decisions require two-step verification." />
    {error ? <p role="alert">Refresh to load inspections.</p> : <InspectionReviews rows={data as Parameters<typeof InspectionReviews>[0]['rows']} />}
  </div>
}
