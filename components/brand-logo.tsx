import Link from 'next/link'
import { cn } from '@/lib/utils'

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 38"
      className={cn('size-9 shrink-0', className)}
      aria-hidden="true"
      fill="currentColor"
    >
      <path d="M18 1 35 10 18 19 1 10Z" fill="#26c495" />
      <path d="m1 14 17 9 17-9v6l-17 9-17-9Z" fill="#03976f" />
      <path d="m1 23 17 9 17-9v6l-17 9-17-9Z" />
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
      className={cn('inline-flex items-center gap-2 rounded-md font-semibold tracking-[-.055em]', light ? 'text-white' : 'text-navy', className)}
      aria-label="ResourceHub home"
    >
      <LogoMark className="size-[1.95em]" />
      <span className="text-[1.38em]">ResourceHub</span>
    </Link>
  )
}
