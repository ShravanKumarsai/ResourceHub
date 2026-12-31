import { LockKeyhole } from 'lucide-react'
import { OfflineBooking } from '@/components/app/offline-booking'
import { UtilityPanel } from '@/components/site/utility-panel'

export default function OfflinePage() {
  return <UtilityPanel title="Saved booking" icon={<LockKeyhole />}>
    <p className="text-ink-muted">Save an encrypted reference from My bookings on this device. Bookmark this page to read it offline.</p>
    <OfflineBooking />
    <p className="border-t border-line pt-4 text-ink-muted">This copy can be out of date. Reconnect to check for changes and collect equipment.</p>
  </UtilityPanel>
}
