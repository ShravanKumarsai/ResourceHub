import { CircleCheck, CircleDashed, CirclePause, CircleX, Clock3, RotateCcw, TriangleAlert, OctagonAlert, Wrench } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  BOOKING_STATUS_LABEL,
  INCIDENT_STATUS_LABEL,
  SEVERITY_LABEL,
} from '@/lib/format'
import type {
  Availability,
  BookingStatus,
  IncidentSeverity,
  IncidentStatus,
} from '@/lib/types'

type Tone = 'pending' | 'approved' | 'rejected' | 'completed' | 'info' | 'critical' | 'maintenance'

const TONE_CLASS: Record<Tone, string> = {
  pending: 'bg-status-pending-bg text-status-pending',
  approved: 'bg-status-approved-bg text-status-approved',
  rejected: 'bg-status-rejected-bg text-status-rejected',
  completed: 'bg-status-completed-bg text-status-completed',
  info: 'bg-status-info-bg text-status-info',
  critical: 'bg-status-critical text-white',
  maintenance: 'bg-status-maintenance-bg text-status-maintenance',
}

const TONE_ICON = {
  approved: CircleCheck, pending: Clock3, rejected: CircleX,
  info: CircleDashed, completed: RotateCcw, critical: OctagonAlert, maintenance: Wrench,
}

function Badge({ tone, children, className, icon: Icon = TONE_ICON[tone] }: {
  tone: Tone
  children: React.ReactNode
  className?: string
  icon?: typeof CircleCheck
}) {
  return (
    <span data-status={tone} className={cn(
      'inline-flex min-h-7 max-w-full items-center gap-1.5 rounded-md px-2.5 py-1 text-xs leading-4 font-semibold',
      TONE_CLASS[tone],
      className,
    )}>
      <Icon aria-hidden size={14} strokeWidth={2.1} className="shrink-0" />
      {children}
    </span>
  )
}

const BOOKING_TONE: Record<BookingStatus, Tone> = {
  pending: 'pending',
  approved: 'info',
  'in-use': 'info',
  completed: 'completed',
  rejected: 'rejected',
  cancelled: 'completed',
}

export function BookingStatusBadge({ status, className }: { status: BookingStatus; className?: string }) {
  return (
    <Badge icon={status === 'cancelled' ? CircleX : status === 'approved' ? CircleCheck : undefined} tone={BOOKING_TONE[status]} className={className}>
      {BOOKING_STATUS_LABEL[status]}
    </Badge>
  )
}

const AVAILABILITY_TONE: Record<Availability, Tone> = {
  available: 'approved',
  limited: 'pending',
  unavailable: 'rejected',
}

export function AvailabilityBadge({ availability, underRepair, className }: { availability: Availability; underRepair?: boolean; className?: string }) {
  if (underRepair) return <Badge tone="maintenance" className={className}>Under maintenance</Badge>
  return (
    <Badge icon={availability === 'unavailable' ? CirclePause : undefined} tone={AVAILABILITY_TONE[availability]} className={className}>
      {availability === "unavailable" ? "Paused" : availability === "limited" ? "Limited requests" : "Accepting requests"}
    </Badge>
  )
}

const SEVERITY_TONE: Record<IncidentSeverity, Tone> = {
  low: 'completed',
  medium: 'pending',
  high: 'rejected',
  critical: 'critical',
}

export function SeverityBadge({ severity, className }: { severity: IncidentSeverity; className?: string }) {
  return (
    <Badge icon={severity === 'critical' ? OctagonAlert : TriangleAlert} tone={SEVERITY_TONE[severity]} className={className}>
      {SEVERITY_LABEL[severity]}
    </Badge>
  )
}

const INCIDENT_TONE: Record<IncidentStatus, Tone> = {
  open: 'rejected',
  investigating: 'pending',
  resolved: 'approved',
}

export function IncidentStatusBadge({ status, className }: { status: IncidentStatus; className?: string }) {
  return (
    <Badge tone={INCIDENT_TONE[status]} className={className}>
      {INCIDENT_STATUS_LABEL[status]}
    </Badge>
  )
}
