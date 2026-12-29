import { ArrowUpRight } from 'lucide-react'
import { RouteLink as Link } from '@/components/ui/route-link'
import { buttonVariants } from '@/components/ui/button'
import { formatPrice } from '@/lib/format'
import { accessHref } from '@/lib/auth/intent'
import { applicationOptions, modes, type Pricing } from '@/lib/resources/campus'

export function PolicySummary({ policy, baseRate }: { policy?: Pricing; baseRate: number }) {
  const mode = policy?.mode ?? 'internal'
  const { visit, researcher } = applicationOptions(mode)
  const visitor = policy?.visitor_rate ?? baseRate
  return (
    <div className="space-y-2 text-sm">
      <p className="font-semibold">{modes[mode]}{mode === 'department' && policy?.department ? ' · ' + policy.department : ''}</p>
      <dl className="flex flex-wrap gap-x-5 gap-y-1 text-ink-muted">
        {mode !== 'restricted' && <div><dt className="inline">Campus </dt><dd className="inline font-medium text-ink">{formatPrice(baseRate)}</dd></div>}
        {researcher && <div><dt className="inline">{mode === 'restricted' ? 'Researcher' : 'Visitor'} </dt><dd className="inline font-medium text-ink">{formatPrice(visitor)}</dd></div>}
        {visit && <div><dt className="inline">Partner student </dt><dd className="inline font-medium text-ink">{formatPrice(policy?.partner_rate ?? visitor)}</dd></div>}
      </dl>
    </div>
  )
}

export function ApplyLinks({ institution, resource, mode, includeStudent = false }: {
  institution: string
  resource: string
  mode: Pricing['mode']
  includeStudent?: boolean
}) {
  const options = applicationOptions(mode)
  return (
    <div className="flex flex-wrap gap-2 empty:hidden">
      {includeStudent && options.student && (
        <Link href={accessHref('/access', { kind: 'student', institution })} className={buttonVariants({ size: 'sm' })}>Join as a student <ArrowUpRight aria-hidden /></Link>
      )}
      {options.visit && (
        <Link href={accessHref('/access', { kind: 'visit', institution, resource })} className={buttonVariants({ variant: 'outline', size: 'sm' })}>Visiting student <ArrowUpRight aria-hidden /></Link>
      )}
      {options.researcher && (
        <Link href={accessHref('/access', { kind: 'researcher', institution, resource })} className={buttonVariants({ variant: 'outline', size: 'sm' })}>Research application <ArrowUpRight aria-hidden /></Link>
      )}
    </div>
  )
}
