'use client'

import { useEffect, useRef, type ComponentProps } from 'react'
import { useRouter } from 'next/navigation'
import { createPortal } from 'react-dom'
import Link, { useLinkStatus } from 'next/link'

function NavigationProgress() {
  const { pending } = useLinkStatus()
  if (!pending) return null
  // A portal keeps this out of scrolling, transformed and clipped cards.
  return createPortal(
    <div role="status" className="route-progress pointer-events-none fixed inset-x-0 top-0 z-[100] h-0.5 bg-[#fa5c0d]">
      <span className="sr-only">Loading page…</span>
    </div>,
    document.body,
  )
}

// All our pages are dynamic. Viewport prefetching a grid or sidebar can
// trigger dozens of session validations before a single link is selected.
export function RouteLink({ children, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link prefetch={false} {...props}>
      {children}
      <NavigationProgress />
    </Link>
  )
}

// Warm only the card the visitor pauses on. Crossing a grid while moving
// the pointer, or scrolling it on a touch screen, should not fetch routes.
export function ResourceLink({ href, ...props }: ComponentProps<typeof Link> & { href: string }) {
  const router = useRouter()
  const timer = useRef<number | undefined>(undefined)
  function cancel() {
    window.clearTimeout(timer.current)
  }
  function warm() {
    cancel()
    if (document.documentElement.hasAttribute('data-data-saver')) return
    timer.current = window.setTimeout(() => router.prefetch(href), 120)
  }
  useEffect(() => cancel, [href])
  return (
    <RouteLink {...props} href={href}
      onPointerEnter={event => { if (event.pointerType === 'mouse') warm() }}
      onPointerLeave={cancel} onPointerDown={cancel} onFocus={event => {
        if (event.currentTarget.matches(':focus-visible')) warm()
      }} onBlur={cancel} onClick={cancel}
    />
  )
}
