import { workspaceInfo } from '@/components/app/workspace-frame'
import Link from 'next/link'
import { catalogueCopy, languages } from '@/lib/pwa/languages'
import { ArrowRight, BookOpen, ChevronDown, Languages, Search, Wifi, Wrench } from 'lucide-react'
import { LogoMark } from '@/components/brand-logo'
import { buttonVariants } from '@/components/ui/button'
import { REQUEST_STATUS } from '@/lib/resources/catalogue'
import { PAGE_SIZE, QUERY_LIMIT, catalogueQuery, readFilters } from '@/lib/resources/catalogue'
import { getCataloguePage } from '@/lib/resources/queries'
import { getOptionalSupabaseConfig } from '@/lib/supabase/config'

export type CompactProps = { searchParams: Promise<Record<string, string | string[] | undefined>> }

const steps = {
  ta: [
    'தகுதி, மணிநேரக் கட்டணம் மற்றும் பயிற்சி விதிகளைப் படிக்கவும். பாதுகாப்பு குறித்த சந்தேகங்களை மேலாளரிடம் கேளுங்கள்.',
    'நிறுவனத்தால் அங்கீகரிக்கப்பட்ட மாணவர் கணக்கில் உள்நுழையவும். தேவைப்பட்டால் பயிற்சிப் பதிவை மேலாளரிடம் சரிபார்க்கவும்.',
    'ஆய்வக நேரப்படி நேரத்தைத் தேர்ந்தெடுக்கவும். காத்திருப்புப் பட்டியலில் இடம் கிடைத்தால் காலக்கெடுவிற்குள் பதிலளிக்கவும்.',
    'ஒப்புதல் கிடைத்ததும் கருவியைப் பெறவும். பெறும்போதும் திருப்பித் தரும்போதும் நிலையைப் பதிவு செய்யவும். சேதம் இருந்தால் பயன்படுத்துவதை நிறுத்தி மேலாளரிடம் தெரிவிக்கவும்.',
  ],
  en: [
    'Check eligibility, hourly cost and the lab’s training rules. Ask the manager about any missing safety instructions before using equipment.',
    'Sign in with an approved student membership at the institution. If training clearance is required, ask the manager to verify your record.',
    'Pick a time in the lab’s time zone. Waiting-list offers expire, so check your bookings and respond before the deadline.',
    'Wait for approval. At collection and return, record the condition of the equipment. Stop using damaged equipment and report it to the manager.',
  ],
  hi: [
    'पात्रता, प्रति घंटे का शुल्क और प्रशिक्षण के नियम पढ़ें। सुरक्षा निर्देश न मिलें तो उपकरण चलाने से पहले प्रबंधक से पूछें।',
    'संस्थान की स्वीकृत छात्र सदस्यता से लॉग इन करें। यदि प्रशिक्षण का सत्यापन ज़रूरी है, तो प्रबंधक से अपना रिकॉर्ड जाँचने का अनुरोध करें।',
    'प्रयोगशाला के स्थानीय समय के अनुसार समय चुनें। प्रतीक्षा सूची में जगह मिलने पर अपनी बुकिंग देखें और समय सीमा के अंदर जवाब दें।',
    'स्वीकृति मिलने के बाद उपकरण लें। लेते और लौटाते समय उसकी स्थिति दर्ज करें। कोई खराबी दिखे तो इस्तेमाल बंद करें और प्रबंधक को सूचित करें।',
  ],
}

const hindiStatus = { available: 'अनुरोध खुले हैं', unavailable: 'अनुरोध बंद हैं', limited: 'सीमित अनुरोध' }

// Translate a small set of exact search terms. Leave listing names and safety
// instructions as posted by the owner, rather than guessing at specifications.
const terms: Record<string, string> = {
  'நுண்ணோக்கி': 'microscope', 'கணினி': 'computer', 'ஆய்வகம்': 'lab', 'அச்சுப்பொறி': 'printer',
  'கருவி': 'equipment', 'இயந்திரம்': 'machine', 'ரோபோ': 'robot',
  'हाइड्रोलिक': 'hydraulic', 'रोबोट': 'robot', 'प्रिंटर': 'printer', 'माइक्रोस्कोप': 'microscope',
  'सूक्ष्मदर्शी': 'microscope', 'मशीन': 'machine', 'प्रयोगशाला': 'lab', 'कंप्यूटर': 'computer',
}

export async function CompactCatalogue({ lang, searchParams }: CompactProps & { lang: 'hi' | 'en' | 'ta' }) {
  const t = catalogueCopy(lang)
  const path = lang === 'en' ? '/lite' : '/' + lang
  const params = new URLSearchParams()
  const [raw, workspace] = await Promise.all([searchParams, workspaceInfo()])
  for (const key of ['q', 'cost', 'page']) {
    const value = raw[key]
    if (typeof value === 'string') params.set(key, value)
  }
  const filters = readFilters(params)
  const term = filters.q.trim()
  const q = Object.hasOwn(terms, term) ? terms[term] : term
  const result = getOptionalSupabaseConfig()
    ? await getCataloguePage({ ...filters, q }).catch(() => null) : null
  const state = lang === 'ta' ? { available: 'முன்பதிவு செய்யலாம்', unavailable: 'முன்பதிவு நிறுத்தப்பட்டுள்ளது', limited: 'குறைந்த இடங்கள்' }
    : lang === 'hi' ? hindiStatus : REQUEST_STATUS
  const link = (page: number) => path + '?' + catalogueQuery({ ...filters, page }) + '#results'
  const currency = new Intl.NumberFormat(lang + '-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0 })
  return (
    <div lang={lang} className="min-h-dvh wrap-anywhere bg-canvas pb-14">
      <a href="#results" className="sr-only focus:not-sr-only">{t('Skip to results', 'नतीजों पर जाएँ', 'முடிவுகளுக்குச் செல்லவும்')}</a>
      <header className="bg-navy text-white [&_:focus-visible]:outline-action">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
          <Link href={workspace?.home ?? '/'} prefetch={false} className="inline-flex min-h-11 items-center gap-2 text-xl font-bold tracking-[-.06em]">
            <LogoMark className="size-8" />ResourceHub
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <Languages size={17} aria-hidden className="text-emphasis" />
            {languages.filter(item => item.code !== lang).map(item =>
              <Link key={item.code} className="inline-flex min-h-11 items-center rounded-lg px-2 font-medium hover:bg-white/10"
                prefetch={false} lang={item.code} href={'/' + item.mode + '?' + catalogueQuery(filters)}>{item.name}</Link>)}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-4 sm:px-6">
        <section className="mt-6 rounded-2xl bg-navy p-5 text-white sm:p-8">
          <p className="flex items-center gap-2 text-sm text-emphasis"><Wifi size={16} aria-hidden />
            {t('Low-data catalogue', 'कम डेटा में खोजें', 'குறைந்த இணையத் தரவில் தேடல்')}</p>
          <h1 className="my-4 text-white text-3xl leading-snug font-semibold motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-200 sm:text-4xl">
            {t('Find lab equipment', 'प्रयोगशाला के उपकरण खोजें', 'ஆய்வகக் கருவிகளைத் தேடுங்கள்')}
          </h1>
          <form action={path} method="get" role="search" className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
            <input type="search" name="q" defaultValue={filters.q} maxLength={QUERY_LIMIT}
              className="h-12 min-w-0 rounded-xl bg-white px-4 text-ink placeholder:text-ink-muted focus-visible:outline-action"
              aria-label={t('Equipment or institution', 'उपकरण या संस्थान', 'கருவி அல்லது நிறுவனம்')}
              placeholder={t('Equipment or institution', 'उपकरण या संस्थान', 'கருவி அல்லது நிறுவனம்')} />
            <select name="cost" defaultValue={filters.cost} aria-label={t('Cost', 'शुल्क', 'கட்டணம்')}
              className="h-12 rounded-xl bg-white px-3 text-ink focus-visible:outline-action">
              <option value="any">{t('Any cost', 'सभी शुल्क', 'அனைத்துக் கட்டணங்களும்')}</option>
              <option value="free">{t('No charge', 'निःशुल्क', 'இலவசம்')}</option>
              <option value="paid">{t('Paid', 'सशुल्क', 'கட்டணத்துடன்')}</option>
            </select>
            <button className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-action px-5 font-semibold text-navy hover:bg-action-hover focus-visible:outline-white motion-safe:transition-[background-color,scale] motion-safe:active:scale-[.975]">
              <Search size={18} aria-hidden/>{t('Search', 'खोजें', 'தேடு')}
            </button>
          </form>
          <a href="#guide" className="mt-3 inline-flex min-h-11 items-center gap-2 underline underline-offset-4 hover:text-emphasis focus-visible:outline-action">
            <BookOpen size={18} aria-hidden />{t('How to book', 'बुकिंग कैसे करें', 'முன்பதிவு செய்வது எப்படி?')}
          </a>
        </section>
        <section className="mt-8 scroll-mt-5" id="results">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-semibold">
              {t('Equipment', 'उपकरण', 'கருவிகள்')}{result ? ' · ' + result.total : ''}
            </h2>
            <Link prefetch={false} href={path} className="py-3 text-sm font-medium text-teal underline">
              {t('Clear search', 'खोज हटाएँ', 'தேடலை அழி')}
            </Link>
          </div>
          <p className="text-sm leading-6 text-ink-muted">
            {t('This directory skips photos. Open a listing to check the full instructions and available times.', 'नाम संस्थानों द्वारा दिए गए हैं। खोज में अंग्रेज़ी नाम भी आज़माएँ। पूरा विवरण और बुकिंग अंग्रेज़ी में हैं।', 'நிறுவனம் வழங்கிய பெயர்கள் காட்டப்படுகின்றன. ஆங்கிலத்திலும் தேடலாம். முன்பதிவு ஆங்கிலத்தில் உள்ளது.')}
          </p>
          {!result ? (
            <p className="mt-4" role="alert">{t('Could not load listings. Please try again.', 'सूची अभी उपलब्ध नहीं है। फिर से कोशिश करें।', 'பட்டியலைப் பெற முடியவில்லை. மீண்டும் முயலவும்.')}</p>
          ) : result.total === 0 ? (
            <p className="mt-4">{t('No matching equipment. Try a different name.', 'कोई उपकरण नहीं मिला। दूसरा नाम आज़माएँ।', 'கருவி கிடைக்கவில்லை. வேறு பெயரை முயலவும்.')}</p>
          ) : (
            <>
              <ul className="surface-panel mt-4 divide-y divide-line">
                {result.resources.map(r => (
                  <li key={r.id}>
                    <Link prefetch={false} href={'/resources/' + r.id+'?mode='+path.slice(1)+'&from='+encodeURIComponent(catalogueQuery(filters))} className="group block rounded-xl px-4 py-5 hover:bg-teal-soft motion-safe:transition-colors">
                      <div className="flex items-center justify-between gap-3">
                        <h3 className="text-lg font-semibold wrap-anywhere" lang="en">{r.name}</h3>
                        <ArrowRight size={18} className="shrink-0 text-link motion-safe:transition-transform motion-safe:group-hover:translate-x-1" aria-hidden/>
                      </div>
                      <p className="mt-1 text-sm wrap-anywhere text-ink-muted" lang="en">{r.institution} · {r.location}</p>
                      <p className="mt-2 text-sm font-medium leading-6">
                        {r.underRepair ? <span className="inline-flex items-center gap-1.5 rounded-md bg-status-maintenance-bg px-2 align-middle text-status-maintenance">
                          <Wrench size={14} aria-hidden />{t('Under maintenance', 'रखरखाव जारी है', 'பராமரிப்பில் உள்ளது')}
                        </span> : state[r.availability]} · {t('Base rate', 'आधार दर', 'அடிப்படைக் கட்டணம்')} · {r.hourlyRate === 0 ? (t('No charge', 'निःशुल्क', 'இலவசம்'))
                          : currency.format(r.hourlyRate) + (t(' per hour', ' प्रति घंटा', ' ஒரு மணி நேரத்திற்கு'))} · {' '}
                        {r.approval === 'Owner approval' ? (t('Approval required', 'स्वीकृति आवश्यक', 'ஒப்புதல் தேவை'))
                          : (t('Instant booking', 'तुरंत बुकिंग', 'உடனடி முன்பதிவு'))}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
              <nav aria-label={t('Results pages', 'नतीजों के पृष्ठ', 'முடிவுப் பக்கங்கள்')} className="mt-4 flex flex-wrap items-center gap-4">
                {result.page > 1 && <Link prefetch={false} className={buttonVariants({variant:'outline'})} href={link(result.page - 1)}>{t('Previous', 'पीछे', 'முந்தையது')}</Link>}
                {result.total > PAGE_SIZE && <span>{result.page} / {Math.ceil(result.total / PAGE_SIZE)}</span>}
                {result.page * PAGE_SIZE < result.total && <Link prefetch={false} className={buttonVariants({variant:'outline'})} href={link(result.page + 1)}>{t('Next', 'आगे', 'அடுத்தது')}</Link>}
              </nav>
            </>
          )}
        </section>
        <section id="guide" className="surface-panel mt-8 scroll-mt-5 p-5 sm:p-7">
          <h2 className="text-xl font-semibold">{t('How to book', 'बुकिंग कैसे करें', 'முன்பதிவு செய்வது எப்படி?')}</h2>
          <ol className="mt-4 list-decimal space-y-3 pl-5 leading-7 marker:font-bold marker:text-link">
            {steps[lang].map(step => <li key={step} className="pl-2">{step}</li>)}
          </ol>
          {workspace ? <Link href={workspace.home} prefetch={false} className={buttonVariants({className:'mt-5'})}>{t('Return to workspace', 'कार्यस्थान पर वापस जाएँ', 'பணியிடத்திற்குத் திரும்பு')}</Link> :
            <Link href="/login" prefetch={false} className={buttonVariants({className:'mt-5'})}>{t('Log in', 'लॉग इन करें', 'உள்நுழைக')}</Link>}
        </section>
        <details className="group mt-6 rounded-xl border border-line bg-white px-5">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 py-4 font-medium [&::-webkit-details-marker]:hidden">{t('Add ResourceHub to your home screen', 'होम स्क्रीन पर जोड़ें', 'முகப்புத் திரையில் ResourceHub ஐச் சேர்க்கவும்')}
            <ChevronDown aria-hidden className="size-4 shrink-0 text-link group-open:rotate-180 motion-safe:transition-transform" />
          </summary>
          <p className="pb-5 leading-7 text-ink-muted motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1 motion-safe:duration-150">{t('In a supported browser, choose Install app or Add to Home Screen. On iPhone, open Safari’s Share menu and choose Add to Home Screen. Bookings require a connection.', 'ब्राउज़र मेनू से ऐप इंस्टॉल करें या होम स्क्रीन पर जोड़ें चुनें। iPhone पर Safari के शेयर मेनू से होम स्क्रीन पर जोड़ें चुनें। बुकिंग के लिए इंटरनेट आवश्यक है।', 'உலாவி மெனுவில் பயன்பாட்டை நிறுவுதல் அல்லது முகப்புத் திரையில் சேர்த்தல் என்பதைத் தேர்ந்தெடுக்கவும். iPhone இல் Safari பகிர்வு மெனுவைப் பயன்படுத்தவும். முன்பதிவுக்கு இணைய இணைப்பு தேவை.')}</p>
        </details>
      </main>
    </div>
  )
}
