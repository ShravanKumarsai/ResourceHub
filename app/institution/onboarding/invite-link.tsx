'use client'

import { useState } from 'react'
import { Input } from '@/components/ui/input'

export function InviteLink({ id }: { id: string }) {
  const [link, setLink] = useState('')
  const [copied, setCopied] = useState(false)
  return <>
    <button className="min-h-11 font-semibold text-link underline" type="button" onClick={async () => {
      const url = new URL('/invite#' + id, window.location.origin).href
      setLink(url)
      try {
        await navigator.clipboard.writeText(url)
        setCopied(true)
      } catch { setCopied(false) }
    }}>Copy invitation</button>
    {link && <div className="basis-full">
      <p role="status">{copied ? 'Copied. Share privately with the recipient.' : 'Select and copy the link.'}</p>
      <Input value={link} aria-label="Private invitation link" readOnly onFocus={e => e.target.select()} />
    </div>}
  </>
}
