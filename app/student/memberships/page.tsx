import { getActiveInstitutionMemberships, requireWorkspaceRole } from '@/lib/auth/workspace'
import { PageHeader, SectionCard } from '@/components/page-header'
import { RouteLink as Link } from '@/components/ui/route-link'
import { buttonVariants } from '@/components/ui/button'

export const metadata = {title:'Memberships'}
export default async function Memberships() {
  const {user,supabase} = await requireWorkspaceRole('student')
  const memberships = await getActiveInstitutionMemberships(supabase,user.id)
  return <>
    <PageHeader title="Memberships" description="Your university manages these roles. Visitor access can be limited to individual resources and dates."
      actions={<Link href="/access" className={buttonVariants()}>My applications</Link>} />
    {memberships.map(row => <SectionCard key={row.institution_id} title={row.institutions.name}>
      <p className="capitalize">{row.status} · {row.status === 'active' ? row.institution_membership_roles.map(r => r.role.replaceAll('_',' ')).join(', ') : 'Contact the university to check your access'}</p>
      <Link href={'/universities/'+row.institution_id} className="inline-flex min-h-11 items-center font-medium text-link underline">University and equipment</Link>
    </SectionCard>)}
  </>
}
