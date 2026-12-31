import { Reader } from './reader'

export const metadata = { title: 'Offline booking reference', robots: { index: false } }
export default function Offline() {
  return (
    <div className="container-page max-w-xl space-y-4 py-10">
      <h1 className="text-3xl font-semibold">Offline booking reference</h1>
      <p>
        Save one encrypted copy from an approved booking on this device. Open this page in the same browser, even
        offline. It locks after one minute or when you switch tabs.
      </p>
      <p>Use your live booking for collection and return. This copy can go out of date.</p>
      <Reader />
    </div>
  )
}
