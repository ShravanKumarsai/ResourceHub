import { RouteLink as Link } from '@/components/ui/route-link'
import { Bookmark } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { buttonVariants } from '@/components/ui/button'

export function ExploreHeading({research = false}:{research?:boolean}) {
  return <>
      <PageHeader
        title="Explore resources"
        description="Find equipment and spaces, then check a time slot."
        actions={
          <Link href="/student/saved" className={buttonVariants({ variant: 'outline' })}>
            <Bookmark aria-hidden />
            Saved resources
          </Link>
        }
      />
      <nav aria-label="Search mode" className="flex rounded-xl border border-line bg-card p-1 text-sm font-medium sm:w-fit">
        {['Quick search','Research discovery'].map((label,index)=>{
          const selected = Boolean(index)===research
          return <Link key={label} href={index ? '/student/explore/discovery' : '/student/explore'}
            aria-current={selected?'page':undefined}
            className={'inline-flex min-h-11 flex-1 items-center justify-center rounded-lg px-3 text-center motion-safe:transition-colors sm:flex-none sm:px-5 '+(selected?'bg-ink text-white':'hover:bg-canvas')}>{label}</Link>
        })}
      </nav>
  </>
}
