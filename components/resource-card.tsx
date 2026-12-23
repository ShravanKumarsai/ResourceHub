import Link from 'next/link'
import { MapPin } from 'lucide-react'
import { AvailabilityBadge } from '@/components/status-badge'
import { ResourceImage } from '@/components/resource/resource-image'
import { FavoriteButton } from '@/components/resource/favorite-button'
import { formatPrice } from '@/lib/format'
import type { Resource } from '@/lib/types'
import { cn } from '@/lib/utils'

export function ResourceCard({
  resource,
  href,
  className,
  showFavorite = false,
  initialSaved = false,
  showInstitution = true,
  compare,
}: {
  resource: Resource
  href?: string
  className?: string
  showFavorite?: boolean
  initialSaved?: boolean
  showInstitution?: boolean
  compare?: { selected: boolean; disabled: boolean; toggle: () => void }
}) {
  const content = (
    <>
      <div className="bg-surface relative aspect-[16/10] overflow-hidden">
        <ResourceImage
          src={resource.image}
          alt={resource.name}
          sizes="(min-width: 1280px) 33vw, (min-width: 768px) 50vw, 100vw"
          className={
            href
              ? 'object-cover transition-transform duration-300 group-hover:scale-[1.02]'
              : 'object-cover'
          }
        />
        <div className="absolute top-3 left-3">
          <AvailabilityBadge availability={resource.availability} className="bg-white" />
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-3 wrap-anywhere p-4">
        <div>
          <p className="eyebrow">{resource.category}</p>
          <h3
            className={cn(
              'text-ink mt-1 text-[15px] leading-[22px] font-semibold text-pretty',
              href && 'group-hover:text-teal',
            )}
          >
            {resource.name}
          </h3>
        </div>
        <p className="text-ink-muted flex items-start gap-1.5 text-[13px] leading-5">
          <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>
            {showInstitution ? resource.institution : null}
            {showInstitution ? (
              <span className="text-ink-muted"> · {resource.location}</span>
            ) : (
              resource.location
            )}
          </span>
        </p>
        <ul className="flex flex-wrap gap-1.5">
          {resource.training.length > 0 && (
            <li className="bg-teal-soft text-teal rounded-md px-2 py-1 text-xs font-medium">Training listed</li>
          )}
          {resource.highlights.map((h) => (
            <li key={h} className="bg-surface text-navy rounded-md px-2 py-1 text-xs font-medium">
              {h}
            </li>
          ))}
        </ul>
        <div className="border-line-muted mt-auto flex items-center justify-between border-t pt-3 text-[13px]">
          <span className="text-ink font-medium">{formatPrice(resource.hourlyRate)}</span>
          <span className="text-ink-muted">{resource.approval}</span>
        </div>
      </div>
    </>
  )

  return (
    <article
      className={cn(
        'border-line relative flex flex-col overflow-hidden rounded-xl border bg-white',
        href && 'transition-colors duration-150 hover:border-teal/50',
        className,
      )}
    >
      {href ? (
        <Link
          href={href}
          className="group flex h-full flex-col focus-visible:ring-2 focus-visible:ring-teal focus-visible:ring-offset-2"
        >
          {content}
        </Link>
      ) : (
        <div className="flex h-full flex-col">{content}</div>
      )}
      {compare && (
        <label className="border-line-muted flex min-h-11 cursor-pointer items-center gap-2 border-t px-4 text-sm has-disabled:cursor-default has-disabled:text-ink-muted">
          <input type="checkbox" checked={compare.selected} disabled={compare.disabled}
            onChange={compare.toggle} className="accent-primary size-4" />
          Compare <span className="sr-only">{resource.name}, {resource.location}</span>
        </label>
      )}
      {showFavorite ? (
        <div className="absolute top-3 right-3 z-10">
          <FavoriteButton resourceId={resource.id} initialSaved={initialSaved} compact />
        </div>
      ) : null}
    </article>
  )
}
