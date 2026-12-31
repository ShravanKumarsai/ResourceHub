import { cn } from '@/lib/utils'

export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: string
  description?: string
  actions?: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-wrap items-end justify-between gap-4', className)}>
      <div className="min-w-0 max-w-2xl wrap-anywhere">
        <h1 className="text-[28px] leading-tight font-semibold tracking-[-.05em] text-balance sm:text-[36px]">{title}</h1>
        {description ? (
          <p className="text-ink-muted mt-2 text-[15px] leading-6 text-pretty">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  )
}

export function SectionCard({
  id,
  title,
  icon,
  description,
  actions,
  children,
  className,
  bodyClassName,
}: {
  id?: string
  icon?: React.ReactNode
  title?: string
  description?: string
  actions?: React.ReactNode
  children: React.ReactNode
  className?: string
  bodyClassName?: string
}) {
  return (
    <section id={id} className={cn('surface-panel min-w-0', id && 'scroll-mt-5 target:border-action', className)}>
      {title ? (
        <header className="soft-divider rounded-t-xl flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
          <div className="flex min-w-0 flex-1 basis-44 items-start gap-3 wrap-anywhere">
            {icon && <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg bg-teal-soft text-link [&>svg]:size-[18px]">{icon}</span>}
            <div className="min-w-0 self-center">
              <h2 className="text-lg font-semibold tracking-[-.035em]">{title}</h2>
              {description ? <p className="text-ink-muted mt-0.5 text-[13px]">{description}</p> : null}
            </div>
          </div>
          {actions}
        </header>
      ) : null}
      <div className={cn('p-5', bodyClassName)}>{children}</div>
    </section>
  )
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ComponentType<{ className?: string }>
  title: string
  description: string
  action?: React.ReactNode
}) {
  return (
    <div className="border-line bg-white flex flex-col items-center rounded-xl border px-6 py-12 text-center">
      <div className="bg-navy text-emphasis ring-4 ring-teal-soft motion-safe:animate-in motion-safe:zoom-in-90 flex size-12 items-center justify-center rounded-xl">
        <Icon className="size-5" aria-hidden />
      </div>
      <h3 className="mt-4 text-lg font-semibold tracking-[-.035em]">{title}</h3>
      <p className="text-ink-muted mt-1 max-w-sm text-sm leading-6 text-pretty">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  )
}
