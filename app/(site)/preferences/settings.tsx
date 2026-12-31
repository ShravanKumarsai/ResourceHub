'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'

type InstallRequest = Event & { prompt: () => Promise<void> }
type Settings = { large: boolean; quiet: boolean; data: boolean; hindi: boolean }

export function ReadingSettings({ initial, saved }: { initial: Settings; saved: boolean }) {
  const [hi, setHi] = useState(initial.hindi)
  const [install, setInstall] = useState<InstallRequest>()
  useEffect(() => {
    function offer(event: Event) { event.preventDefault(); setInstall(event as InstallRequest) }
    window.addEventListener('beforeinstallprompt', offer)
    return () => window.removeEventListener('beforeinstallprompt', offer)
  }, [])
  const options = [
    ['large', 'Larger text', 'बड़ा टेक्स्ट'],
    ['quiet', 'Reduce motion', 'कम एनिमेशन'],
    ['data', 'Low data · hide equipment photos and reduce motion', 'कम डेटा · तस्वीरें छिपाएँ और एनिमेशन घटाएँ'],
  ] as const
  return <section className="mx-auto max-w-lg space-y-6 px-5 py-12" lang={hi ? 'hi' : 'en'}>
    <h1 className="text-3xl font-semibold tracking-tight">{hi ? 'सुगम्यता और इंस्टॉलेशन' : 'Reading and installation'}</h1>
    {saved && <p role="status">{hi ? 'सेटिंग्स सहेजी गईं।' : 'Preferences saved on this browser.'}</p>}
    <form className="grid gap-4" onSubmit={e => {
      e.preventDefault()
      const fields = new FormData(e.currentTarget)
      const flags = (fields.has('large') ? 'L' : '') + (fields.has('quiet') ? 'Q' : '') + (fields.has('data') ? 'D' : '') + (hi ? 'H' : '')
      document.cookie = 'rh_reading=' + flags + '; Path=/; Max-Age=31536000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '')
      location.assign('/preferences?saved=1')
    }}>
      <label>{hi ? 'सेटिंग्स और ऑफ़लाइन सूचनाएँ' : 'Settings and offline notices'}
        <select value={hi ? 'hi' : 'en'} className="mt-2 block min-h-12 w-full rounded-xl border border-input px-3" onChange={e => setHi(e.target.value === 'hi')}>
          <option value="en">English</option><option value="hi">हिन्दी</option>
        </select>
      </label>
      <div className="divide-y rounded-2xl border bg-white px-4">
        {options.map(([key,en,hindi]) => <label key={key} className="flex min-h-14 cursor-pointer items-center gap-3 py-3">
          <input type="checkbox" name={key} defaultChecked={initial[key]} className="size-5 shrink-0 accent-link" />{hi ? hindi : en}
        </label>)}
      </div>
      <Button type="submit">{hi ? 'सेटिंग्स सहेजें' : 'Save preferences'}</Button>
    </form>
    <a className="block text-link underline" href={hi ? '/hi' : '/lite'}>{hi ? 'हिंदी में उपकरण खोजें' : 'Search the low-data catalogue'}</a>
    <a className="block text-link underline" href="/offline">{hi ? 'सहेजी गई बुकिंग' : 'Read a saved booking'}</a>
    {install ? <Button onClick={async () => { await install.prompt(); setInstall(undefined) }}>{hi ? 'ऐप इंस्टॉल करें' : 'Install ResourceHub'}</Button> :
      <p>{hi ? 'ब्राउज़र मेन्यू या शेयर में होम स्क्रीन पर जोड़ें चुनें।' : 'To install, open the browser menu or Share and choose Add to Home Screen if available.'}</p>}
  </section>
}
