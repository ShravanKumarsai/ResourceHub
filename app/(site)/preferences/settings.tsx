'use client'

import { useEffect, useState } from 'react'
import { ArrowUpRight, Check, CircleCheck, Feather, Languages, Move, Smartphone, Type, WifiOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { catalogueCopy } from '@/lib/pwa/languages'
import { NativeSelect } from '@/components/ui/native-select'

type InstallRequest = Event & { prompt: () => Promise<void> }
type Settings = { large: boolean; quiet: boolean; data: boolean; hindi: boolean; tamil: boolean }

export function ReadingSettings({ initial, saved }: { initial: Settings; saved: boolean }) {
  const [settings, setSettings] = useState(initial)
  const hi = settings.hindi
  const language = settings.tamil ? 'ta' : hi ? 'hi' : 'en'
  const t = catalogueCopy(language)
  const changed = (Object.keys(initial) as (keyof Settings)[]).some(key => initial[key] !== settings[key])
  const [install, setInstall] = useState<InstallRequest>()
  useEffect(() => {
    function offer(event: Event) { event.preventDefault(); setInstall(event as InstallRequest) }
    window.addEventListener('beforeinstallprompt', offer)
    return () => window.removeEventListener('beforeinstallprompt', offer)
  }, [])
  const options = [
    ['large', Type, 'Larger text', 'बड़ा टेक्स्ट', 'Increase text size across ResourceHub.', 'पूरी साइट पर टेक्स्ट का आकार बढ़ाएँ।', 'பெரிய எழுத்துகள்', 'தளம் முழுவதும் எழுத்தின் அளவை அதிகரிக்கவும்.'],
    ['quiet', Move, 'Reduce motion', 'कम एनिमेशन', 'Limit animations and smooth scrolling.', 'एनिमेशन और स्मूथ स्क्रॉलिंग कम करें।', 'அசைவுகளைக் குறை', 'அசைவுகளையும் மென்மையான உருட்டலையும் கட்டுப்படுத்தவும்.'],
    ['data', Feather, 'Low data', 'कम डेटा', 'Hide equipment photos and reduce motion.', 'उपकरणों की तस्वीरें छिपाएँ और एनिमेशन घटाएँ।', 'குறைந்த தரவு', 'கருவிகளின் படங்களை மறைத்து அசைவுகளைக் குறைக்கவும்.'],
  ] as const
  return <section className="bg-canvas py-8 sm:py-14" lang={language}>
    <div className="mx-auto max-w-5xl px-4 wrap-anywhere sm:px-6">
      <p className="eyebrow">{t('This browser', 'इस ब्राउज़र पर', 'இந்த உலாவி')}</p>
      <h1 className="mt-2 mb-7 text-3xl font-semibold tracking-tight sm:text-4xl">{t('Reading and installation', 'सुगम्यता और इंस्टॉलेशन', 'வாசிப்பும் நிறுவலும்')}</h1>
      <div className="grid items-start gap-5 lg:grid-cols-[1.65fr_1fr]">
        <form className="surface-panel min-w-0 px-4 sm:px-6" onSubmit={e => {
          e.preventDefault()
          const flags = (settings.large ? 'L' : '') + (settings.quiet ? 'Q' : '') + (settings.data ? 'D' : '') + (settings.tamil ? 'T' : hi ? 'H' : '')
          document.cookie = 'rh_reading=' + flags + '; Path=/; Max-Age=31536000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '')
          location.assign('/preferences?saved=1')
        }}>
          <label className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-5 text-sm font-semibold">
            <span className="flex items-center gap-3"><Languages aria-hidden className="size-5 shrink-0 text-link"/>{t('Settings and offline notices', 'सेटिंग्स और ऑफ़लाइन सूचनाएँ', 'அமைப்புகள் மற்றும் இணைய இணைப்பு அறிவிப்புகள்')}</span>
            <NativeSelect value={language} className="h-11 min-w-32" onChange={e => setSettings({ ...settings, hindi: e.target.value === 'hi', tamil: e.target.value === 'ta' })}>
              <option value="en">English</option><option value="hi">हिन्दी</option><option value="ta">தமிழ்</option>
            </NativeSelect>
          </label>
          {options.map(([key, Icon, en, hindi, description, translated, tamil, tamilDescription]) => (
            <label key={key} className="flex cursor-pointer items-center gap-3 border-b border-line-muted py-5">
              <Icon aria-hidden className="size-5 shrink-0 text-link"/>
              <span className="min-w-0 flex-1 font-semibold">{t(en, hindi, tamil)}
                <span className="mt-1 block text-sm font-normal text-ink-muted">{t(description, translated, tamilDescription)}</span>
              </span>
              <span className="relative inline-flex shrink-0">
                <input type="checkbox" name={key} checked={settings[key]} onChange={e => setSettings({ ...settings, [key]: e.target.checked })}
                  className="peer h-7 w-12 cursor-pointer appearance-none rounded-full bg-ink-muted transition-colors checked:bg-link forced-colors:appearance-auto" />
                <span aria-hidden className="pointer-events-none absolute top-1 left-1 grid size-5 place-items-center rounded-full bg-white text-transparent shadow-sm transition-transform peer-checked:translate-x-5 peer-checked:text-link forced-colors:hidden"><Check className="size-3.5" /></span>
              </span>
            </label>
          ))}
          <div className="flex flex-wrap items-center gap-3 py-5">
            <Button type="submit">{t('Save preferences', 'सेटिंग्स सहेजें', 'அமைப்புகளைச் சேமி')}</Button>
            {changed && <Button type="button" variant="ghost" onClick={() => setSettings(initial)}>{t('Undo changes', 'बदलाव हटाएँ', 'மாற்றங்களை நீக்கு')}</Button>}
            <p role="status" className="inline-flex items-center gap-1.5 text-sm text-status-approved empty:hidden">
              {saved && !changed && <><CircleCheck aria-hidden className="size-4 shrink-0"/>{t('Preferences saved on this browser.', 'सेटिंग्स सहेजी गईं।', 'அமைப்புகள் இந்த உலாவியில் சேமிக்கப்பட்டன.')}</>}
            </p>
          </div>
        </form>
        <aside className="grid min-w-0 gap-4">
          <div className="space-y-3 rounded-xl bg-[#242424] p-6 text-white">
            <Smartphone aria-hidden className="size-7 text-emphasis" />
            <h2 className="text-xl font-semibold tracking-tight text-white">{t('Add to Home Screen', 'होम स्क्रीन पर जोड़ें', 'முகப்புத் திரையில் சேர்')}</h2>
            {install ? <Button onClick={async () => { await install.prompt(); setInstall(undefined) }}>{t('Install ResourceHub', 'ऐप इंस्टॉल करें', 'ResourceHub ஐ நிறுவு')}</Button> :
              <p className="text-sm leading-6 text-white/80">{t('Open your browser menu or Share and choose Add to Home Screen if available.', 'ब्राउज़र मेन्यू या शेयर में होम स्क्रीन पर जोड़ें चुनें।', 'உலாவி மெனு அல்லது பகிர்வு விருப்பத்தைத் திறந்து முகப்புத் திரையில் சேர்ப்பதைத் தேர்ந்தெடுக்கவும்.')}</p>}
          </div>
          <div className="surface-panel divide-y divide-line px-4 text-sm font-medium">
            <a className="flex min-h-14 items-center gap-3 py-3 hover:text-link" href={t('/lite', '/hi', '/ta')}><Feather aria-hidden className="size-4 shrink-0 text-link"/>{t('Search the low-data catalogue', 'हिंदी में उपकरण खोजें', 'கருவிகளைத் தமிழில் தேடுங்கள்')}<ArrowUpRight className="ml-auto size-4 shrink-0" aria-hidden/></a>
            <a className="flex min-h-14 items-center gap-3 py-3 hover:text-link" href="/offline"><WifiOff aria-hidden className="size-4 shrink-0 text-link"/>{t('Read a saved booking', 'सहेजी गई बुकिंग', 'சேமித்த முன்பதிவைப் படிக்கவும்')}<ArrowUpRight className="ml-auto size-4 shrink-0" aria-hidden/></a>
          </div>
        </aside>
      </div>
    </div>
  </section>
}
