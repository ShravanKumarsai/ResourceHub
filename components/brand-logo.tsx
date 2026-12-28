import { RouteLink as Link } from '@/components/ui/route-link'
import { cn } from '@/lib/utils'

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      className={cn('size-9 shrink-0', className)}
      aria-hidden="true"
      fill="currentColor"
    >
      <path fill="#f9530a" fillRule="evenodd" d="M1 12 20 1l19 11v16L20 39 1 28zm8 4v8l7 4V20l8-4v12l7-4v-8l-11-6z" />
    </svg>
  )
}

export function BrandLogo({
  href = '/',
  className,
  light,
}: {
  href?: string
  className?: string
  light?: boolean
}) {
  return (
    <Link
      href={href}
      className={cn('inline-flex min-h-11 items-center gap-2 rounded-md font-bold tracking-[-.06em]', light ? 'text-white' : 'text-navy', className)}
      aria-label="ResourceHub home"
    >
      <LogoMark className="size-[1.95em]" />
      <span className="text-[1.38em]">ResourceHub</span>
    </Link>
  )
}
