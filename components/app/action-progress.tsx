'use client'

import { LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import styles from './action-motion.module.css'

type Props = React.ComponentProps<typeof Button> & {
  pending: boolean
  pendingLabel: string
}

export function ProgressButton({ pending, pendingLabel, disabled, children, className, ...props }: Props) {
  return (
    <Button
      {...props}
      disabled={disabled || pending}
      aria-busy={pending}
      className={cn('relative isolate overflow-hidden', pending && 'rounded-full disabled:opacity-100', className)}
    >
      {pending && <span aria-hidden className={styles.progress} />}
      <span aria-live="polite" className="inline-flex items-center gap-2">
        {pending ? <><LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin" />{pendingLabel}</> : children}
      </span>
    </Button>
  )
}
