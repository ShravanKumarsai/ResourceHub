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
      'grid gap-px overflow-hidden rounded-2xl border border-navy bg-navy text-white motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-200',
      items.length === 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2',
      items.length === 4 && 'xl:grid-cols-4',
      items.length === 5 && 'xl:grid-cols-5',
    )}>
      {items.map(({ label, value, detail, icon: Icon, href }) => {
        const body = <>
          <span className="flex items-center justify-between gap-2">
            <Icon size={19} className="text-emphasis" aria-hidden />
            {href && <ArrowUpRight size={16} aria-hidden className="text-white/65 group-hover:text-emphasis motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:-translate-y-0.5" />}
          </span>
          <span className="mt-3 text-[13px] font-medium leading-5 text-white/85">{label}</span>
          <strong className="my-1 text-3xl font-semibold tracking-tight tabular-nums">{value ?? '—'}</strong>
          <span className="text-xs leading-5 text-white/75">{detail}</span>
        </>
        const base = 'flex h-full flex-col p-3.5 wrap-anywhere sm:p-5'
        return (
          <li key={label} className={cn('min-w-0 shadow-[0_0_0_1px_#ffffff26]', items.length === 5 && 'last:col-span-2 xl:last:col-span-1')}>
            {href ? <Link href={href} className={cn(base, 'group hover:bg-white/10 focus-visible:outline-emphasis focus-visible:-outline-offset-4 motion-safe:transition-colors')}>{body}</Link>
              : <div className={base}>{body}</div>}
          </li>
        )
      })}
    </ul>
  )
}
