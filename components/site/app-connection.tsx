'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { WifiOff } from 'lucide-react'

export function AppConnection({ hindiNotices, tamilNotices }: { hindiNotices?: boolean; tamilNotices?: boolean }) {
  const [offline, setOffline] = useState(false)
  const path = usePathname()
  const tamil = path === '/ta' || (path !== '/hi' && tamilNotices)
  const hindi = path === '/hi' || hindiNotices

  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && window.isSecureContext && 'serviceWorker' in navigator) {
      // The push preferences page uses this same registration. Registration alone
      // never requests notification permission or creates a push subscription.
      void navigator.serviceWorker.register('/service-worker.js', { updateViaCache: 'none' })
        .catch(() => { /* Browsing still works in contexts that block service workers. */ })
    }
    const changed = () => setOffline(!navigator.onLine)
    changed()
    window.addEventListener('online', changed)
    window.addEventListener('offline', changed)
    return () => {
      window.removeEventListener('online', changed)
      window.removeEventListener('offline', changed)
    }
  }, [])

  return (
    <div role="status" lang={tamil ? 'ta' : hindi ? 'hi' : 'en'}>
      {offline && (
        <div className="flex items-center justify-center gap-3 bg-navy px-4 py-3 text-sm text-white">
          <WifiOff size={18} aria-hidden className="shrink-0" />
          {tamil ? 'இணைய இணைப்பு இல்லை. மீண்டும் சமர்ப்பிக்கும் முன் இணையத்துடன் இணைந்து முன்பதிவுகளைச் சரிபார்க்கவும்.' : hindi ? 'आप ऑफ़लाइन हैं। बुकिंग की पुष्टि के लिए दोबारा कनेक्ट करें।'
            : 'You’re offline. Reconnect and check your bookings before submitting again.'}
        </div>
      )}
    </div>
  )
}
