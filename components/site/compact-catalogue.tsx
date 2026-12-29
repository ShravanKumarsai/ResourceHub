import Link from 'next/link'
import { ArrowRight, BookOpen, ChevronDown, Languages, Search, Wifi, Wrench } from 'lucide-react'
import { LogoMark } from '@/components/brand-logo'
import { buttonVariants } from '@/components/ui/button'
import { REQUEST_STATUS } from '@/lib/resources/catalogue'
import { PAGE_SIZE, QUERY_LIMIT, catalogueQuery, readFilters } from '@/lib/resources/catalogue'
import { getCataloguePage } from '@/lib/resources/queries'
import { getOptionalSupabaseConfig } from '@/lib/supabase/config'

export type CompactProps = { searchParams: Promise<Record<string, string | string[] | undefined>> }

const steps = {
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
const hindiTerms: Record<string, string> = {
  'हाइड्रोलिक': 'hydraulic', 'रोबोट': 'robot', 'प्रिंटर': 'printer', 'माइक्रोस्कोप': 'microscope',
  'सूक्ष्मदर्शी': 'microscope', 'मशीन': 'machine', 'प्रयोगशाला': 'lab', 'कंप्यूटर': 'computer',
}

export async function CompactCatalogue({ lang, searchParams }: CompactProps & { lang: 'hi' | 'en' }) {
  const hi = lang === 'hi'
  const path = hi ? '/hi' : '/lite'
  const params = new URLSearchParams()
  const raw = await searchParams
  for (const key of ['q', 'cost', 'page']) {
    const value = raw[key]
    if (typeof value === 'string') params.set(key, value)
  }
  const filters = readFilters(params)
  const term = filters.q.trim()
  const q = Object.hasOwn(hindiTerms, term) ? hindiTerms[term] : term
  const result = getOptionalSupabaseConfig()
    ? await getCataloguePage({ ...filters, q }).catch(() => null) : null
  const state = hi ? hindiStatus : REQUEST_STATUS
  const link = (page: number) => path + '?' + catalogueQuery({ ...filters, page }) + '#results'
  const alternative = (hi ? '/lite' : '/hi') + '?' + catalogueQuery(filters)
  const currency = new Intl.NumberFormat(hi ? 'hi-IN' : 'en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0 })
  return (
    <div lang={lang} className="min-h-dvh bg-canvas pb-14">
      <a href="#results" className="sr-only focus:not-sr-only">{hi ? 'नतीजों पर जाएँ' : 'Skip to results'}</a>
      <header className="bg-navy text-white [&_:focus-visible]:outline-action">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
          <Link href="/" prefetch={false} className="inline-flex min-h-11 items-center gap-2 text-xl font-bold tracking-[-.06em]">
            <LogoMark className="size-8" />ResourceHub
          </Link>
          <Link className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 font-medium hover:bg-white/10 motion-safe:transition-colors"
            prefetch={false} lang={hi ? 'en' : 'hi'} href={alternative}>
            <Languages size={17} aria-hidden className="text-emphasis" />{hi ? 'English' : 'हिन्दी'}
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-4 sm:px-6">
        <section className="mt-6 rounded-2xl bg-navy p-5 text-white sm:p-8">
          <p className="flex items-center gap-2 text-sm text-emphasis"><Wifi size={16} aria-hidden />
            {hi ? 'कम डेटा में खोजें' : 'Low-data catalogue'}</p>
          <h1 className="my-4 text-white text-3xl leading-snug font-semibold motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-200 sm:text-4xl">
            {hi ? 'प्रयोगशाला के उपकरण खोजें' : 'Find lab equipment'}
          </h1>
          <form action={path} method="get" role="search" className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
            <input type="search" name="q" defaultValue={filters.q} maxLength={QUERY_LIMIT}
              className="h-12 min-w-0 rounded-xl bg-white px-4 text-ink placeholder:text-ink-muted focus-visible:outline-action"
              aria-label={hi ? 'उपकरण या संस्थान' : 'Equipment or institution'}
              placeholder={hi ? 'उपकरण या संस्थान' : 'Equipment or institution'} />
            <select name="cost" defaultValue={filters.cost} aria-label={hi ? 'शुल्क' : 'Cost'}
              className="h-12 rounded-xl bg-white px-3 text-ink focus-visible:outline-action">
              <option value="any">{hi ? 'सभी शुल्क' : 'Any cost'}</option>
              <option value="free">{hi ? 'निःशुल्क' : 'No charge'}</option>
              <option value="paid">{hi ? 'सशुल्क' : 'Paid'}</option>
            </select>
            <button className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-action px-5 font-semibold text-navy hover:bg-action-hover focus-visible:outline-white motion-safe:transition-[background-color,scale] motion-safe:active:scale-[.975]">
              <Search size={18} aria-hidden/>{hi ? 'खोजें' : 'Search'}
            </button>
          </form>
          <a href="#guide" className="mt-3 inline-flex min-h-11 items-center gap-2 underline underline-offset-4 hover:text-emphasis focus-visible:outline-action">
            <BookOpen size={18} aria-hidden />{hi ? 'बुकिंग कैसे करें' : 'How to book'}
          </a>
        </section>
        <section className="mt-8 scroll-mt-5" id="results">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-semibold">
              {hi ? 'उपकरण' : 'Equipment'}{result ? ' · ' + result.total : ''}
            </h2>
            <Link prefetch={false} href={path} className="py-3 text-sm font-medium text-teal underline">
              {hi ? 'खोज हटाएँ' : 'Clear search'}
            </Link>
          </div>
          <p className="text-sm leading-6 text-ink-muted">
            {hi ? 'नाम संस्थानों द्वारा दिए गए हैं। खोज में अंग्रेज़ी नाम भी आज़माएँ। पूरा विवरण और बुकिंग अंग्रेज़ी में हैं।'
              : 'This directory skips photos. Open a listing to check the full instructions and available times.'}
          </p>
          {!result ? (
            <p className="mt-4" role="alert">{hi ? 'सूची अभी उपलब्ध नहीं है। फिर से कोशिश करें।' : 'Could not load listings. Please try again.'}</p>
          ) : result.total === 0 ? (
            <p className="mt-4">{hi ? 'कोई उपकरण नहीं मिला। दूसरा नाम आज़माएँ।' : 'No matching equipment. Try a different name.'}</p>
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
                          <Wrench size={14} aria-hidden />{hi ? 'रखरखाव जारी है' : 'Under maintenance'}
                        </span> : state[r.availability]} · {hi ? 'आधार दर' : 'Base rate'} · {r.hourlyRate === 0 ? (hi ? 'निःशुल्क' : 'No charge')
                          : currency.format(r.hourlyRate) + (hi ? ' प्रति घंटा' : ' per hour')} · {' '}
                        {r.approval === 'Owner approval' ? (hi ? 'स्वीकृति आवश्यक' : 'Approval required')
                          : (hi ? 'तुरंत बुकिंग' : 'Instant booking')}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
              <nav aria-label={hi ? 'नतीजों के पृष्ठ' : 'Results pages'} className="mt-4 flex flex-wrap items-center gap-4">
                {result.page > 1 && <Link prefetch={false} className={buttonVariants({variant:'outline'})} href={link(result.page - 1)}>{hi ? 'पीछे' : 'Previous'}</Link>}
                {result.total > PAGE_SIZE && <span>{result.page} / {Math.ceil(result.total / PAGE_SIZE)}</span>}
                {result.page * PAGE_SIZE < result.total && <Link prefetch={false} className={buttonVariants({variant:'outline'})} href={link(result.page + 1)}>{hi ? 'आगे' : 'Next'}</Link>}
              </nav>
            </>
          )}
        </section>
        <section id="guide" className="surface-panel mt-8 scroll-mt-5 p-5 sm:p-7">
          <h2 className="text-xl font-semibold">{hi ? 'बुकिंग कैसे करें' : 'How to book'}</h2>
          <ol className="mt-4 list-decimal space-y-3 pl-5 leading-7 marker:font-bold marker:text-link">
            {steps[lang].map(step => <li key={step} className="pl-2">{step}</li>)}
          </ol>
          <Link href="/login" prefetch={false} className={buttonVariants({className:'mt-5'})}>{hi ? 'लॉग इन करें' : 'Log in'}</Link>
        </section>
        <details className="group mt-6 rounded-xl border border-line bg-white px-5">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 py-4 font-medium [&::-webkit-details-marker]:hidden">{hi ? 'होम स्क्रीन पर जोड़ें' : 'Add ResourceHub to your home screen'}
            <ChevronDown aria-hidden className="size-4 shrink-0 text-link group-open:rotate-180 motion-safe:transition-transform" />
          </summary>
          <p className="pb-5 leading-7 text-ink-muted motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1 motion-safe:duration-150">{hi
            ? 'ब्राउज़र मेनू से ऐप इंस्टॉल करें या होम स्क्रीन पर जोड़ें चुनें। iPhone पर Safari के शेयर मेनू से होम स्क्रीन पर जोड़ें चुनें। बुकिंग के लिए इंटरनेट आवश्यक है।'
            : 'In a supported browser, choose Install app or Add to Home Screen. On iPhone, open Safari’s Share menu and choose Add to Home Screen. Bookings require a connection.'}</p>
        </details>
      </main>
    </div>
  )
}
