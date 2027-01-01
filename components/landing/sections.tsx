import { workspaceInfo } from '@/components/app/workspace-frame'
import Image from 'next/image'
import { RouteLink as Link } from '@/components/ui/route-link'
import {
  ArrowRight,
  ArrowUpRight,
} from 'lucide-react'
import { ResourceCard } from '@/components/resource-card'
import { buttonVariants } from '@/components/ui/button'
import { getLandingInventory } from '@/lib/resources/queries'
import { RecentlyViewed } from '@/components/explore/recent'
import { cn } from '@/lib/utils'
import { spotlightResource } from './inventory'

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

  if (inventory.total < 2) return null
  const spotlight = spotlightResource(inventory.resources)
  const featured = inventory.resources.filter(item => item.id !== spotlight?.id).slice(0, 3)
  return (
    <section className="border-t py-12">
      <div className="container-page">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <SectionHeading
            eyebrow="Featured resources"
            title="Recently listed resources"
            description="Compare locations, hourly rates and approval requirements."
          />
          <Link href="/explore" className={buttonVariants({ variant: 'outline' })}>
            Explore catalogue
            <ArrowRight />
          </Link>
        </div>
        {featured.length ? (
          <div className={cn("mt-8 grid gap-5", featured.length > 1 && "md:grid-cols-2", featured.length > 2 && "lg:grid-cols-3")}>
            {featured.map((resource) => (
              <ResourceCard
                key={resource.id}
                wide={featured.length === 1}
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
      <div className="grid gap-5 md:grid-cols-3" role="status" aria-label="Loading listings">{[1,2,3].map(i => <div key={i} className="h-72 rounded-xl bg-surface max-md:not-first:hidden" />)}</div>
    </section>
  )
}

export async function ForInstitutions() {
  const workspace = await workspaceInfo()
  return (
    <section id="institutions" className="container-page scroll-mt-20 py-14 md:py-20">
      <div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-16">
        <div className="relative aspect-[1.85] overflow-hidden rounded-xl bg-surface">
          <Image
            alt="University fabrication workshop"
            fill
            sizes="(max-width: 639px) calc(100vw - 32px), (max-width: 1023px) calc(100vw - 48px), (max-width: 1279px) calc(50vw - 64px), 576px"
            className="object-cover"
            src="/images/hero-lab.png"
            loading="lazy"
            fetchPriority="low"
          />
        </div>
        <div id="about" className="max-w-lg scroll-mt-24">
          <p className="eyebrow">For institutions</p>
          <h2 className="mt-3 text-3xl font-semibold sm:text-[38px]">Share your lab with researchers.</h2>
          <p className="text-ink-muted mt-4 leading-7">ResourceHub gives each lab control over who can book its equipment. Set hourly rates in rupees, verify training and manage maintenance alongside reservations.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            {workspace ? <>
              <Link href="/access?kind=institution" className={buttonVariants({size:'lg'})}>Register a university <ArrowUpRight /></Link>
              <Link href="/auth/status" className={buttonVariants({variant:'ghost',size:'lg'})}>Manage access</Link>
            </> : <>
            <Link href="/register" className={buttonVariants({size:'lg'})}>Join as a manager <ArrowUpRight /></Link>
            <Link href="/institution/login" className={buttonVariants({variant:'ghost',size:'lg'})}>Administrator login</Link>
            </>}
          </div>
        </div>
      </div>
    </section>
  )
}
