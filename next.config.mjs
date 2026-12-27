import { isPublishableKey } from './lib/supabase/public-key.mjs'

const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
if (key && !isPublishableKey(key)) throw new Error('Expected a Supabase publishable key.')

const storage = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
const images = storage && URL.canParse(storage) && new URL(storage).protocol === 'https:'
  ? [new URL('/storage/v1/object/public/resource-images/**', storage)] : []

export default {
  images: {
    remotePatterns: images,
    maximumRedirects: 0,
    formats: ['image/webp'],
  },
  poweredByHeader: false,
  devIndicators: false,
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'geolocation=(), microphone=(), camera=()' },
    ] }]
  },
}
