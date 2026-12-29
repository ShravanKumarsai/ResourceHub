import { ResourceLink as Link } from '@/components/ui/route-link'
import { ArrowUpRight, MapPin } from 'lucide-react'
import { AvailabilityBadge } from '@/components/status-badge'
import { ResourceImage } from '@/components/resource/resource-image'
import { FavoriteButton } from '@/components/resource/favorite-button'
import type { Opening } from '@/lib/resources/catalogue'
import { formatPrice, formatINR, formatDate } from '@/lib/format'
import type { Resource } from '@/lib/types'
import { hasCampusName } from '@/lib/auth/campus'
import { cn } from '@/lib/utils'

export function ResourceCard({
  resource,
  href,
  className,
  wide = false,
  priority = false,
  showFavorite = false,
  initialSaved = false,
  showInstitution = true,
  compare, minutes = 60, date, opening,
}: {
  minutes?: number
  opening?: Opening | null
  date?: string
  resource: Resource
  href?: string
  className?: string
  wide?: boolean
  priority?: boolean
  showFavorite?: boolean
  initialSaved?: boolean
  showInstitution?: boolean
  compare?: { selected: boolean; disabled: boolean; toggle: () => void }
}) {
  const content = (
    <>
      <div className={cn("bg-surface relative aspect-[16/10] overflow-hidden", wide && "md:aspect-auto md:min-h-60 md:w-[40%]")}>
        <ResourceImage
          src={resource.image}
          priority={priority}
          alt={resource.name}
          sizes={wide
            ? '(min-width: 1280px) 380px, (min-width: 768px) 40vw, calc(100vw - 32px)'
            : '(min-width: 1280px) 390px, (min-width: 640px) calc(50vw - 32px), calc(100vw - 32px)'}
          className={
            href
              ? 'object-cover motion-safe:transition-transform duration-200 ease-out motion-safe:group-hover:scale-[1.025]'
              : 'object-cover'
          }
        />
        <div className="absolute top-3 left-3">
          <AvailabilityBadge underRepair={resource.underRepair} availability={resource.availability} className="shadow-sm" />
        </div>
      </div>
      <div className={cn("flex min-w-0 flex-1 flex-col gap-3 wrap-anywhere p-4", wide && "md:px-7 md:py-5")}>
        <div>
          <p className="eyebrow">{resource.category}</p>
          <h3
            className={cn(
              'text-ink mt-1 text-lg leading-6 tracking-[-.035em] font-semibold text-pretty',
              wide && 'md:text-[28px] md:leading-tight',
              href && 'group-hover:text-teal',
            )}
          >
            {resource.name}
          </h3>
        </div>
        <p className="text-ink-muted flex items-start gap-1.5 text-[13px] leading-5">
          <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>{showInstitution && hasCampusName(resource.institution) && resource.institution + ' · '}{resource.location}</span>
        </p>
        {date && <div className="rounded-lg bg-canvas p-3 text-sm leading-6 tabular-nums">
          <p className="font-semibold">{formatDate(date)} · {minutes} min</p>
          {resource.availability==='unavailable' ? 'Requests paused' : minutes>resource.maxDurationHours*60 ?
            'Exceeds the maximum session length' : opening?.kind==='none' ?
            'No matching opening. Check the schedule for waiting list options.' :
            opening ? <><p>{opening.kind==='match'?'Matches':'Nearby'} · {opening.start}–{opening.end} IST</p>
            <p>{formatINR(resource.hourlyRate*minutes/60)} base estimate · Check your rate before booking</p></> :
            'Sign in with approved access to check this date.'}
        </div>}
        {wide && <p className="line-clamp-2 text-sm leading-6 text-ink-muted">{resource.description}</p>}
        {(resource.training.length > 0 || resource.highlights.length > 0) && <ul className="flex flex-wrap gap-1.5">
          {resource.training.length > 0 && (
            <li className="bg-teal-soft text-teal rounded-md px-2 py-1 text-xs font-medium">Training listed</li>
          )}
          {resource.highlights.map((h) => (
            <li key={h} className="bg-surface text-navy rounded-md px-2 py-1 text-xs font-medium">
              {h}
            </li>
          ))}
        </ul>}
        <div className="border-line-muted mt-auto flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-[13px]">
          <span className="text-ink font-medium">Base · {formatPrice(resource.hourlyRate)}</span>
          <span className="text-ink-muted">{resource.approval}</span>
          {wide && <span className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-teal-soft px-3 font-semibold text-teal transition-colors group-hover:bg-teal group-hover:text-white group-active:bg-teal group-active:text-white">View times <ArrowUpRight size={16} aria-hidden /></span>}
        </div>
      </div>
    </>
  )

  return (
    <article
      className={cn(
        'border-line relative flex flex-col overflow-hidden rounded-2xl border bg-white shadow-[0_3px_12px_#17171508]',
        href && 'transition-colors duration-150 hover:border-teal/50',
        className,
      )}
    >
      {href ? (
        <Link
          href={href}
          className={cn("group flex h-full flex-col focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal", wide && "md:flex-row")}
        >
          {content}
        </Link>
      ) : (
        <div className="flex h-full flex-col">{content}</div>
      )}
      {compare && (
        <label className="border-line-muted flex min-h-11 cursor-pointer items-center gap-2 border-t px-4 text-sm transition-colors has-checked:bg-teal-soft has-checked:text-link has-disabled:cursor-default has-disabled:text-ink-muted">
          <input type="checkbox" checked={compare.selected} disabled={compare.disabled}
            onChange={compare.toggle} className="accent-teal size-4" />
          Compare <span className="sr-only">{resource.name}, {resource.location}</span>
        </label>
      )}
      {showFavorite ? (
        <div className={cn("absolute top-3 right-3 z-10", wide && "md:right-[calc(60%+12px)]")}>
          <FavoriteButton resourceId={resource.id} initialSaved={initialSaved} compact />
        </div>
      ) : null}
    </article>
  )
}
