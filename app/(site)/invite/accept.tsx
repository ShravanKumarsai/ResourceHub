'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { isUuid } from '@/lib/auth/access'

export function AcceptInvite({ accept }: { accept: (data: FormData) => Promise<void> }) {
  const [token, setToken] = useState<string | null>(null)
  useEffect(() => {
    const read = () => setToken(window.location.hash.slice(1))
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])
  if (token === null) return null
  if (!isUuid(token)) return <p role="alert">Open the complete link from your university.</p>
  return <form action={accept}>
    <input type="hidden" name="id" value={token} />
    <Button type="submit">Accept invitation</Button>
  </form>
}
