import { flushSync } from 'react-dom'

// Restrict snapshots to intentional, synchronous local UI changes. Never
// delay a server navigation, drag, focus change or network request.
export function selectionTransition(change: () => void) {
  const doc = document as Document & {
    startViewTransition?: (update: () => void) => { ready: Promise<void> }
  }
  if (
    !doc.startViewTransition ||
    document.documentElement.hasAttribute('data-quiet') ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
    document.visibilityState !== 'visible'
  ) {
    change()
    return
  }
  const transition = doc.startViewTransition(() => flushSync(change))
  // Browsers can skip a transition when a newer input interrupts it.
  void transition.ready.catch(() => {})
}
