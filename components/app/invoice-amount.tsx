import { Badge } from '@/components/status-badge'
import { formatINR } from '@/lib/format'

export function InvoiceAmount({ amount, state }: { amount: number; state: string }) {
  const tone = state === 'settled' ? 'approved' : state === 'approved' ? 'info' : state === 'declined' ? 'rejected' : 'pending'
  return <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
    <strong className="text-2xl font-semibold tracking-tight tabular-nums">{formatINR(amount)}</strong>
    <Badge tone={tone} className="capitalize">{state}</Badge>
  </div>
}
