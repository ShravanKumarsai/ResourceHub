import { GlobalCommands } from '@/components/app/global-commands'
import { VitalObserver } from '@/components/site/vital-observer'
import { AppConnection } from '@/components/site/app-connection'
import type { Metadata, Viewport } from 'next'
import { GeistSans } from 'geist/font/sans'
import { GeistMono } from 'geist/font/mono'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { cookies } from 'next/headers'
import { preferenceCookie, readSettings } from '@/lib/pwa/preferences'
import { ReadingSettings } from '@/components/site/reading-settings'
import './globals.css'
import './reading.css'

// Every HTML response uses a fresh script nonce supplied by proxy.ts.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: {
    default: 'ResourceHub | Shared engineering resources across institutions',
    template: '%s | ResourceHub',
  },
  icons: { icon: '/icon.svg', apple: '/resourcehub-192.png' },
  description:
    'ResourceHub lets students, researchers, and institutions find, book, and manage laboratory equipment, workshops, and computing resources across participating universities.',
}

export const viewport: Viewport = {
  themeColor: '#0e0e0d',
  width: 'device-width',
  initialScale: 1,
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const settings = readSettings((await cookies()).get(preferenceCookie)?.value)
  return (
    <html
      lang="en"
      data-large-text={settings.large || undefined}
      data-data-saver={settings.dataSaver || undefined}
      data-quiet={settings.quiet || settings.dataSaver || undefined}
      data-scroll-behavior="smooth"
      className={`${GeistSans.variable} ${GeistMono.variable} bg-white`}
    >
      <body className="min-h-dvh font-sans antialiased">
        <ReadingSettings settings={settings}>
          <TooltipProvider>
            <AppConnection />
            <GlobalCommands />
            <VitalObserver />
            {children}
            <Toaster position="top-right" />
          </TooltipProvider>
        </ReadingSettings>
      </body>
    </html>
  )
}
