'use client'

import { useEffect, useState } from 'react'
import { ArrowUpRight, Check, CircleCheck, Feather, Languages, Move, Smartphone, Type, WifiOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'

type InstallRequest = Event & { prompt: () => Promise<void> }
type Settings = { large: boolean; quiet: boolean; data: boolean; hindi: boolean }

export function ReadingSettings({ initial, saved }: { initial: Settings; saved: boolean }) {
  const [settings, setSettings] = useState(initial)
  const hi = settings.hindi
  const changed = (Object.keys(initial) as (keyof Settings)[]).some(key => initial[key] !== settings[key])
  const [install, setInstall] = useState<InstallRequest>()
  useEffect(() => {
    function offer(event: Event) { event.preventDefault(); setInstall(event as InstallRequest) }
    window.addEventListener('beforeinstallprompt', offer)
    return () => window.removeEventListener('beforeinstallprompt', offer)
  }, [])
  const options = [
    ['large', Type, 'Larger text', 'बड़ा टेक्स्ट', 'Increase text size across ResourceHub.', 'पूरी साइट पर टेक्स्ट का आकार बढ़ाएँ।'],
    ['quiet', Move, 'Reduce motion', 'कम एनिमेशन', 'Limit animations and smooth scrolling.', 'एनिमेशन और स्मूथ स्क्रॉलिंग कम करें।'],
    ['data', Feather, 'Low data', 'कम डेटा', 'Hide equipment photos and reduce motion.', 'उपकरणों की तस्वीरें छिपाएँ और एनिमेशन घटाएँ।'],
  ] as const
  return <section className="bg-canvas py-8 sm:py-14" lang={hi ? 'hi' : 'en'}>
    <div className="mx-auto max-w-5xl px-4 wrap-anywhere sm:px-6">
      <p className="eyebrow">{hi ? 'इस ब्राउज़र पर' : 'This browser'}</p>
      <h1 className="mt-2 mb-7 text-3xl font-semibold tracking-tight sm:text-4xl">{hi ? 'सुगम्यता और इंस्टॉलेशन' : 'Reading and installation'}</h1>
      <div className="grid items-start gap-5 lg:grid-cols-[1.65fr_1fr]">
        <form className="surface-panel min-w-0 px-4 sm:px-6" onSubmit={e => {
          e.preventDefault()
          const flags = (settings.large ? 'L' : '') + (settings.quiet ? 'Q' : '') + (settings.data ? 'D' : '') + (hi ? 'H' : '')
          document.cookie = 'rh_reading=' + flags + '; Path=/; Max-Age=31536000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '')
          location.assign('/preferences?saved=1')
        }}>
          <label className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-5 text-sm font-semibold">
            <span className="flex items-center gap-3"><Languages aria-hidden className="size-5 shrink-0 text-link"/>{hi ? 'सेटिंग्स और ऑफ़लाइन सूचनाएँ' : 'Settings and offline notices'}</span>
            <NativeSelect value={hi ? 'hi' : 'en'} className="h-11 min-w-32" onChange={e => setSettings({ ...settings, hindi: e.target.value === 'hi' })}>
              <option value="en">English</option><option value="hi">हिन्दी</option>
            </NativeSelect>
          </label>
          {options.map(([key, Icon, en, hindi, description, translated]) => (
            <label key={key} className="flex cursor-pointer items-center gap-3 border-b border-line-muted py-5">
              <Icon aria-hidden className="size-5 shrink-0 text-link"/>
              <span className="min-w-0 flex-1 font-semibold">{hi ? hindi : en}
                <span className="mt-1 block text-sm font-normal text-ink-muted">{hi ? translated : description}</span>
              </span>
              <span className="relative inline-flex shrink-0">
                <input type="checkbox" name={key} checked={settings[key]} onChange={e => setSettings({ ...settings, [key]: e.target.checked })}
                  className="peer h-7 w-12 cursor-pointer appearance-none rounded-full bg-ink-muted transition-colors checked:bg-link forced-colors:appearance-auto" />
                <span aria-hidden className="pointer-events-none absolute top-1 left-1 grid size-5 place-items-center rounded-full bg-white text-transparent shadow-sm transition-transform peer-checked:translate-x-5 peer-checked:text-link forced-colors:hidden"><Check className="size-3.5" /></span>
              </span>
            </label>
          ))}
          <div className="flex flex-wrap items-center gap-3 py-5">
            <Button type="submit">{hi ? 'सेटिंग्स सहेजें' : 'Save preferences'}</Button>
            {changed && <Button type="button" variant="ghost" onClick={() => setSettings(initial)}>{hi ? 'बदलाव हटाएँ' : 'Undo changes'}</Button>}
            <p role="status" className="inline-flex items-center gap-1.5 text-sm text-status-approved empty:hidden">
              {saved && !changed && <><CircleCheck aria-hidden className="size-4 shrink-0"/>{hi ? 'सेटिंग्स सहेजी गईं।' : 'Preferences saved on this browser.'}</>}
            </p>
          </div>
        </form>
        <aside className="grid min-w-0 gap-4">
          <div className="space-y-3 rounded-xl bg-[#242424] p-6 text-white">
            <Smartphone aria-hidden className="size-7 text-emphasis" />
            <h2 className="text-xl font-semibold tracking-tight text-white">{hi ? 'होम स्क्रीन पर जोड़ें' : 'Add to Home Screen'}</h2>
            {install ? <Button onClick={async () => { await install.prompt(); setInstall(undefined) }}>{hi ? 'ऐप इंस्टॉल करें' : 'Install ResourceHub'}</Button> :
              <p className="text-sm leading-6 text-white/80">{hi ? 'ब्राउज़र मेन्यू या शेयर में होम स्क्रीन पर जोड़ें चुनें।' : 'Open your browser menu or Share and choose Add to Home Screen if available.'}</p>}
          </div>
          <div className="surface-panel divide-y divide-line px-4 text-sm font-medium">
            <a className="flex min-h-14 items-center gap-3 py-3 hover:text-link" href={hi ? '/hi' : '/lite'}><Feather aria-hidden className="size-4 shrink-0 text-link"/>{hi ? 'हिंदी में उपकरण खोजें' : 'Search the low-data catalogue'}<ArrowUpRight className="ml-auto size-4 shrink-0" aria-hidden/></a>
            <a className="flex min-h-14 items-center gap-3 py-3 hover:text-link" href="/offline"><WifiOff aria-hidden className="size-4 shrink-0 text-link"/>{hi ? 'सहेजी गई बुकिंग' : 'Read a saved booking'}<ArrowUpRight className="ml-auto size-4 shrink-0" aria-hidden/></a>
          </div>
        </aside>
      </div>
    </div>
  </section>
}
