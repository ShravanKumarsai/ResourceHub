'use client'

import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'

export function InviteLink({ id }: { id: string }) {
  const [fallback, setFallback] = useState('')
  const [copied, setCopied] = useState(false)
  return <>
    <Button variant="outline" type="button" onClick={async () => {
      const url = new URL('/invite#' + id, window.location.origin).href
      try {
        await navigator.clipboard.writeText(url)
        setCopied(true)
        setFallback('')
      } catch {
        setCopied(false)
        setFallback(url)
      }
    }}>
      {copied ? <Check aria-hidden className="text-status-approved" /> : <Copy aria-hidden />}
      Copy invitation
    </Button>
    <p role="status" className="order-last mt-2 basis-full text-sm empty:hidden">
      {copied ? 'Copied. Share privately with the recipient.' : fallback && 'Select and copy the private link.'}
    </p>
    {fallback && <div className="order-last mt-2 flex min-w-0 basis-full gap-2">
      <Input value={fallback} aria-label="Private invitation link" readOnly onFocus={e => e.target.select()} />
      <Button type="button" variant="ghost" onClick={() => setFallback('')}>Hide link</Button>
    </div>}
  </>
}
