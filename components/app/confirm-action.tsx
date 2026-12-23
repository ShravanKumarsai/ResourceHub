'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import styles from './action-motion.module.css'

const HOLD_MS = 850

type Props = {
  title: string
  description: string
  action: string
  onConfirm: () => void
  children: React.ReactNode
  destructive?: boolean
  disabled?: boolean
  size?: 'sm' | 'default'
  className?: string
}

/** A completed hold commits on release. A tap or keyboard click gets a separate confirmation step. */
export function ConfirmAction({ title, description, action, onConfirm, children, disabled, destructive, size = 'sm', className }: Props) {
  const [open, setOpen] = useState(false)
  const [armed, setArmed] = useState(false)
  const [holding, setHolding] = useState(false)
  const [ready, setReady] = useState(false)
  const timer = useRef<number | null>(null)
  const held = useRef(false)
  const hintId = useId()

  function resetHold() {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
    held.current = false
    setReady(false)
    setHolding(false)
  }

  function changeOpen(next: boolean) {
    resetHold()
    setArmed(false)
    setOpen(next)
  }

  useEffect(() => {
    if (!open) return
    window.addEventListener('blur', resetHold)
    return () => {
      window.removeEventListener('blur', resetHold)
      if (timer.current !== null) window.clearTimeout(timer.current)
    }
  }, [open])

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger render={<Button type="button" variant={destructive ? 'destructive' : 'outline'} size={size} className={className} disabled={disabled} />}>
        {children}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="pr-7">
          <DialogTitle className="text-lg font-semibold wrap-anywhere">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <p id={hintId} role="status" className="text-ink-muted text-xs">
          {armed ? 'Select confirm to continue, or go back.' : 'Hold and release, or select twice to confirm.'}
        </p>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => changeOpen(false)}>Go back</Button>
          <button
            type="button"
            className={buttonVariants({ variant: destructive ? 'destructive' : 'default', className: `relative isolate overflow-hidden ${styles.hold}` })}
            style={{ '--hold-duration': `${HOLD_MS}ms` } as React.CSSProperties}
            data-holding={holding || undefined}
            aria-describedby={hintId}
            disabled={disabled}
            onPointerDown={(event) => {
              if (armed || event.button !== 0 || !event.isPrimary) return
              resetHold()
              setHolding(true)
              timer.current = window.setTimeout(() => {
                held.current = true
                setReady(true)
              }, HOLD_MS)
            }}
            onPointerLeave={resetHold}
            onPointerCancel={resetHold}
            onBlur={resetHold}
            onContextMenu={(event) => event.preventDefault()}
            onClick={(event) => {
              const confirmed = armed || (held.current && event.detail > 0)
              resetHold()
              if (!confirmed) {
                setArmed(true)
                return
              }
              changeOpen(false)
              onConfirm()
            }}
          >
            <span aria-hidden className={styles.fill} />
            {armed ? `Confirm ${action}` : ready ? 'Release to confirm' : `Hold to ${action}`}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
