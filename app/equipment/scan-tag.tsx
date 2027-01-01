'use client'

import { useEffect, useRef, useState } from 'react'
import { Nfc } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { RouteLink as Link } from '@/components/ui/route-link'

type Unit = { id: string; name: string }
type Reader = {
  scan: (options: { signal: AbortSignal }) => Promise<void>
  onreading: (event: { message: { records: { recordType: string; data: DataView }[] } }) => void
  onreadingerror: () => void
}

export function ScanTag({ units }: { units: Unit[] }) {
  const current = useRef<AbortController | null>(null)
  const [scanning, setScanning] = useState(false)
  const [status, setStatus] = useState('')
  const [match, setMatch] = useState<Unit>()
  useEffect(() => () => current.current?.abort(), [])

  async function scan() {
    const NDEFReader = (window as Window & {NDEFReader?: new () => Reader}).NDEFReader
    if (!NDEFReader) return setStatus('Web NFC is unavailable. Scan the QR label with your camera or choose a unit below.')
    current.current?.abort()
    const controller = new AbortController()
    current.current = controller
    const stop = (message: string) => {
      if (controller.signal.aborted) return
      controller.abort()
      setScanning(false)
      setStatus(message)
    }
    const timer = window.setTimeout(() => stop('Scan timed out. Try again or choose a unit below.'), 30000)
    controller.signal.addEventListener('abort', () => window.clearTimeout(timer), { once: true })
    setMatch(undefined)
    setScanning(true)
    setStatus('Hold a tag containing the ResourceHub collection label URL near your phone.')
    try {
      const reader = new NDEFReader()
      reader.onreadingerror = () => stop('Could not read this tag. Try the QR label instead.')
      reader.onreading = event => {
        if (controller.signal.aborted) return
        // Never navigate to or display an arbitrary tag URL.
        const record = event.message.records.find(r => r.recordType === 'url')
        const url = record && new TextDecoder().decode(record.data)
        const unit = units.find(r => url === window.location.origin + '/owner/handover?asset=' + r.id)
        if (!unit) return stop('This is not a collection label for one of your managed units.')
        setMatch(unit)
        stop('Check the physical label before opening the passport.')
      }
      await reader.scan({ signal: controller.signal })
    } catch { stop('NFC scanning is unavailable. Check permission or use the QR label.') }
  }
  return <div className="min-w-0 max-w-sm space-y-2 text-sm">
    <Button variant="outline" type="button" onClick={() => {
      if (!scanning) return scan()
      current.current?.abort()
      setStatus('')
      setScanning(false)
    }}><Nfc aria-hidden/>{scanning ? 'Cancel scan' : 'Scan NFC tag'}</Button>
    <p role="status" className="text-ink-muted empty:hidden">{status}</p>
    {match && <Link href={'/equipment?id=' + match.id} className="inline-flex min-h-11 items-center font-semibold text-link underline">{match.name}</Link>}
  </div>
}
