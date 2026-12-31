import { OfflineBooking } from '@/components/app/offline-booking'

export default function OfflinePage() {
  return <section className="mx-auto max-w-lg space-y-4 px-5 py-12">
    <h1 className="text-3xl font-semibold">Saved booking</h1>
    <p>Save one encrypted reference from My bookings on this device. Bookmark this page to read it offline. Reconnect to check for changes and collect equipment.</p>
    <OfflineBooking />
  </section>
}
