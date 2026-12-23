import { AppConnection } from '@/components/site/app-connection'
import type { Metadata, Viewport } from 'next'
import { GeistSans } from 'geist/font/sans'
import { GeistMono } from 'geist/font/mono'
import '@fontsource/instrument-serif/latin-400-italic.css'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import './globals.css'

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
  themeColor: '#191a18',
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${GeistSans.variable} ${GeistMono.variable} bg-white`}>
      <body className="min-h-dvh font-sans antialiased">
        <TooltipProvider>
          <AppConnection />
          {children}
          <Toaster position="top-right" />
        </TooltipProvider>
      </body>
    </html>
  )
}
