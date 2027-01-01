import { CampusBenchmark } from "./campus-benchmark"
import { RouteLink as Link } from '@/components/ui/route-link'
import { BrandLogo } from '@/components/brand-logo'

const COLUMNS = [
  {
    title: 'Platform',
    links: [
      { href: '/discover', label: 'Research discovery' },
      { href: '/explore', label: 'Explore resources' },
      { href: '/#how-it-works', label: 'How it works' },
      { href: '/demo', label: 'Try a guided demo' },
      { href: '/status', label: 'Service status' },
      { href: '/support', label: 'Contact support' },
      { href: '/register', label: 'Create an account' },
      { href: '/login', label: 'Log in' },
    ],
  },
  {
    title: 'Institutions',
    links: [
      { href: '/universities', label: 'University directory' },
      { href: '/access?kind=institution', label: 'Register your institution' },
      { href: '/#institutions', label: 'Approvals and safety' },
      { href: '/institution/login', label: 'Administrator login' },
    ],
  },
  {
    title: 'ResourceHub',
    links: [
      { href: '/#about', label: 'About' },
      { href: '/#categories', label: 'Equipment categories' },
      { href: '/#how-it-works', label: 'Booking guide' },
      { href: '/preferences', label: 'Reading & installation' },
      { href: '/offline', label: 'Saved booking' },
      { href: '/lite', label: 'Low-data catalogue' },
      { href: '/hi', label: 'हिन्दी में खोजें' },
      { href: '/ta', label: 'தமிழில் தேடுங்கள்' },
    ],
  },
]

export function SiteFooter() {
  return (
    <footer className="bg-navy-deep text-white">
      <div className="container-page grid gap-6 py-9 md:gap-10 md:py-14 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="max-w-xs">
          <BrandLogo light />
          <p className="mt-4 text-sm leading-6 text-white/70">
            Shared laboratory, workshop, and computing resources for students, researchers, and
            institutions.
          </p>
        </div>
        {COLUMNS.map((col) => (
          <nav key={col.title} aria-label={col.title}>
            <h2 className="text-xs font-semibold tracking-[0.08em] text-white/60 uppercase">
              {col.title}
            </h2>
            <ul className="mt-2 md:mt-4 md:space-y-2.5">
              {col.links.map((l) => (
                <li key={l.label}>
                  <Link href={l.href} lang={l.href === '/hi' ? 'hi' : l.href === '/ta' ? 'ta' : undefined} className="inline-flex min-h-11 items-center text-sm md:min-h-6 text-white/85 hover:text-white hover:underline">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <CampusBenchmark />
      <div className="border-t border-white/10">
        <div className="container-page flex flex-col gap-2 py-5 text-xs text-white/60 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} ResourceHub</p>
          <Link href="#main" className="inline-flex min-h-11 items-center hover:text-white">Back to top ↑</Link>
        </div>
      </div>
    </footer>
  )
}
