import { ArrowUpRight, type LucideIcon } from 'lucide-react'
import { RouteLink as Link } from '@/components/ui/route-link'
import { cn } from '@/lib/utils'

type Metric = {
  label: string
  value: string | number | null | undefined
  detail: string
  icon: LucideIcon
  href?: string
}

export function OperationsSummary({ label, items }: { label: string; items: Metric[] }) {
  return (
    <ul aria-label={label} className={cn(
      'grid gap-px overflow-hidden rounded-2xl border border-navy bg-navy text-white motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-150 motion-safe:ease-out',
      items.length === 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2',
      items.length === 4 && 'xl:grid-cols-4',
      items.length === 5 && 'xl:grid-cols-5',
    )}>
      {items.map(({ label, value, detail, icon: Icon, href }) => {
        const body = <>
          <div className="flex items-center gap-2">
            <Icon size={18} className="shrink-0 text-emphasis" aria-hidden />
            <strong className="text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">{value ?? '—'}</strong>
            {href && <ArrowUpRight size={16} aria-hidden className="ml-auto shrink-0 text-white/65 group-hover:text-emphasis motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:-translate-y-0.5 motion-safe:group-active:scale-90" />}
          </div>
          <div className="min-w-0">
            <p className="text-[13px] font-medium leading-5 text-white/90 sm:text-sm">{label}</p>
            <p className="mt-0.5 text-xs leading-4 text-white/70">{detail}</p>
          </div>
        </>
        const base = cn(
          'flex h-full flex-col gap-1.5 p-3 wrap-anywhere sm:gap-3 sm:p-5',
          items.length === 3 && 'max-sm:flex-row max-sm:items-center max-sm:gap-4',
        )
        const interactive = cn(base, 'group hover:bg-white/10 active:bg-white/15 focus-visible:outline-emphasis focus-visible:-outline-offset-4 motion-safe:transition-colors motion-safe:duration-100')
        return (
          <li key={label} className={cn('min-w-0 shadow-[0_0_0_1px_#ffffff26]', items.length === 5 && 'last:col-span-2 xl:last:col-span-1')}>
            {!href ? <div className={base}>{body}</div>
              : href.startsWith('#') ? <a href={href} className={interactive}>{body}</a>
              : <Link href={href} className={interactive}>{body}</Link>}
          </li>
        )
      })}
    </ul>
  )
}
