import Link from 'next/link'
import {
  ArrowRight,
  ClipboardCheck,
  ShieldCheck,
  Siren,
  History,
} from 'lucide-react'
import { ResourceCard } from '@/components/resource-card'
import { buttonVariants } from '@/components/ui/button'
import { getLandingInventory } from '@/lib/resources/queries'
import { RecentlyViewed } from '@/components/explore/recent'
import { cn } from '@/lib/utils'

function SectionHeading({
  eyebrow,
  title,
  description,
  className,
}: {
  eyebrow: string
  title: string
  description?: string
  className?: string
}) {
  return (
    <div className={cn('max-w-2xl', className)}>
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="text-navy mt-2 text-3xl leading-tight font-semibold text-balance">{title}</h2>
      {description ? (
        <p className="text-ink-muted mt-3 text-base leading-7 text-pretty">{description}</p>
      ) : null}
    </div>
  )
}

export async function LiveResourceShowcase() {
  const inventory = await getLandingInventory()
  if (!inventory) {
    return (
      <section className="container-page py-16 lg:py-20" aria-labelledby="resource-error-heading">
        <div className="border-line rounded-xl border bg-white p-6" role="alert">
          <h2 id="resource-error-heading" className="text-navy text-xl font-semibold">
            Resource listings are temporarily unavailable
          </h2>
          <p className="text-ink-muted mt-2 text-sm leading-6">
            Please try again later or visit the catalogue.
          </p>
          <Link href="/explore" className={cn(buttonVariants({ variant: 'outline' }), 'mt-4')}>
            Open resource catalogue
            <ArrowRight />
          </Link>
        </div>
      </section>
    )
  }

  const featured = inventory.resources.slice(0, 3)
  return (
    <section className="py-16">
      <div className="container-page">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <SectionHeading
            eyebrow="Featured resources"
            title="Recently listed equipment"
            description="Compare locations, costs and approval rules. Check with the lab if training or safety details are missing."
          />
          <Link href="/explore" className={buttonVariants({ variant: 'outline' })}>
            Explore catalogue
            <ArrowRight />
          </Link>
        </div>
        {featured.length ? (
          <div className={cn("mt-8 grid gap-5 md:grid-cols-2", featured.length > 2 && "lg:grid-cols-3")}>
            {featured.map((resource) => (
              <ResourceCard
                key={resource.id}
                resource={resource}
                href={`/resources/${resource.id}`}
              />
            ))}
          </div>
        ) : (
          <p className="border-line mt-8 rounded-xl border bg-white p-6 text-sm text-ink-muted">
            No public resource listings are available yet.
          </p>
        )}
        <RecentlyViewed />
      </div>
    </section>
  )
}

export function ResourceShowcaseLoading() {
  return (
    <section className="container-page py-16 lg:py-20" aria-busy="true">
      <div className="grid gap-5 md:grid-cols-3" role="status" aria-label="Loading listings">{[1,2,3].map(i => <div key={i} className="h-72 animate-pulse rounded-xl bg-surface" />)}</div>
    </section>
  )
}

const GOVERNANCE = [
  {
    icon: ShieldCheck,
    title: 'Eligibility and training requirements',
    body: 'Check the lab’s eligibility and induction rules before requesting time.',
  },
  {
    icon: History,
    title: 'Complete audit trail',
    body: 'Requests, decisions, check-outs, and returns are logged with names and timestamps.',
  },
  {
    icon: Siren,
    title: 'Incident and safety reporting',
    body: 'Faults and near misses are reported against the booking and tracked to resolution.',
  },
]

export function Governance() {
  return (
    <section className="bg-navy text-white">
      <div className="container-page grid gap-10 py-16 lg:grid-cols-[0.9fr_1.1fr] lg:py-20">
        <div>
          <p className="text-xs font-semibold tracking-[0.08em] text-[#7CCAD3] uppercase">
            Safety and governance
          </p>
          <h2 className="mt-2 text-3xl leading-tight font-semibold text-balance text-white">
            Built for institutions that need to know who used what, and in what condition.
          </h2>
          <p className="mt-4 max-w-md text-base leading-7 text-white/75">
            ResourceHub gives laboratory managers the controls they already rely on, without the
            email threads and spreadsheets.
          </p>
        </div>
        <ul className="grid gap-4">
          {GOVERNANCE.map((g) => (
            <li
              key={g.title}
              className="flex gap-4 rounded-xl border border-white/15 bg-white/5 p-5"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-white/10">
                <g.icon className="size-5 text-[#7CCAD3]" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-base font-semibold text-white">{g.title}</h3>
                <p className="mt-1 text-sm leading-6 text-white/75">{g.body}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

export function ForInstitutions() {
  return (
    <section id="institutions" className="container-page scroll-mt-20 py-16 lg:py-20">
      <div className="border-line grid gap-8 rounded-2xl border bg-white p-6 sm:p-10 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
        <div>
          <p className="eyebrow">For institutions and resource owners</p>
          <h2 className="text-navy mt-2 text-3xl leading-tight font-semibold text-balance">
            List equipment once. Share it responsibly.
          </h2>
          <p className="text-ink-muted mt-3 max-w-xl text-base leading-7">
            Publish specifications, set approval rules and training requirements, and review
            requests from a single queue. See utilisation, returns, and incidents at a glance.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/register" className={buttonVariants({ size: 'lg' })}>
              Register as an owner
            </Link>
            <Link href="/login" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
              Log in to manage resources
            </Link>
          </div>
        </div>
        <ul className="bg-canvas border-line-muted divide-line-muted divide-y rounded-xl border">
          {[
            'Approval workflows with conflict detection',
            'Utilisation and booking analytics',
            'Condition records at check-out and check-in',
            'Incident queue with severity tracking',
          ].map((t) => (
            <li key={t} className="flex items-center gap-3 px-4 py-3.5 text-sm">
              <ClipboardCheck className="text-teal size-4 shrink-0" aria-hidden="true" />
              {t}
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

export function About() {
  return (
    <section id="about" className="bg-canvas border-line scroll-mt-20 border-t py-16 lg:py-20">
      <div className="container-page grid gap-10 lg:grid-cols-2">
        <SectionHeading
          eyebrow="About ResourceHub"
          title="Specialist equipment should not sit idle behind one department."
          description="ResourceHub is a shared access platform for engineering institutions. It helps capital equipment reach more learners and researchers while keeping owners in control of safety, scheduling, and care."
        />
        <p className="text-ink-muted self-center text-base leading-7 text-pretty">
          Browse publicly listed equipment, compare capabilities, and discover shared resources
          without needing an account.
        </p>
      </div>
    </section>
  )
}

export function FinalCta() {
  return (
    <section className="container-page py-16 text-center lg:py-20">
      <h2 className="text-navy mx-auto max-w-2xl text-3xl leading-tight font-semibold text-balance">
        Find the resource that gets your project moving.
      </h2>
      <p className="text-ink-muted mx-auto mt-3 max-w-xl text-base leading-7">
        Browse the catalogue without an account, then sign in when you are ready to request time.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link href="/explore" className={buttonVariants({ size: 'xl' })}>
          Explore resources
        </Link>
        <Link href="/register" className={buttonVariants({ variant: 'outline', size: 'xl' })}>
          Create account
        </Link>
      </div>
    </section>
  )
}
