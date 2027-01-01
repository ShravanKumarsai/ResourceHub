import { NAV, relatedStudentPages } from '@/lib/nav'
import { PageHeader } from '@/components/page-header'
import { RouteLink as Link } from '@/components/ui/route-link'

export const metadata = { title: 'More tools' }
export default function More() {
  return <>
    <PageHeader title="More tools" description="Open a research tool, manage your university access or change account settings."/>
    <div className="grid items-start gap-4 sm:grid-cols-2">
      {[...NAV.student.slice(1), {heading:'Booking tools',items:relatedStudentPages}].map(group =>
        <section className="surface-panel px-4 py-3" key={group.heading}>
          <h2 className="mb-2 font-semibold">{group.heading}</h2>
          {group.items.map(({href, label, icon: Icon}) => <Link href={href} key={href} className="flex min-h-12 items-center gap-3 border-t border-line text-sm font-medium hover:text-link"><Icon aria-hidden size={18}/>{label}</Link>)}
        </section>)}
    </div>
  </>
}
