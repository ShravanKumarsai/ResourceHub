'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import dynamic from 'next/dynamic'
const Launcher = dynamic(() => import('./command-launcher'))

// The three primary workspaces have an eager shell. Elsewhere, fetch the
// palette only on demand to keep the public catalogue light.
export function GlobalCommands() {
  const path = usePathname()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    setOpen(false)
    if (/^\/(student|owner|institution)(\/|$)/.test(path)) return
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [path])
  return open ? <Launcher close={() => setOpen(false)} /> : null
}
