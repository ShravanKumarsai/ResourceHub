import { isPublishableKey } from './public-key.mjs'

type SupabaseConfig = {
  url: string
  publishableKey: string
}

function readSupabaseConfig(): SupabaseConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const publishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim()

  if (!url || !publishableKey || !isPublishableKey(publishableKey)) return null
  if (!URL.canParse(url)) return null
  const parsed = new URL(url)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)
  if (parsed.protocol !== 'https:' && !(local && parsed.protocol === 'http:')) return null
  if (parsed.username || parsed.password || parsed.search || parsed.hash) return null
  return { url, publishableKey }
}

export function getOptionalSupabaseConfig() {
  return readSupabaseConfig()
}

export function getSupabaseConfig(): SupabaseConfig {
  const config = readSupabaseConfig()

  if (config) {
    return config
  }

  const missingVariables: string[] = []
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()) {
    missingVariables.push('NEXT_PUBLIC_SUPABASE_URL')
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim()) {
    missingVariables.push('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY')
  }

  if (!missingVariables.length) {
    throw new Error('Invalid Supabase URL or public key. Use an HTTPS URL and a publishable or anon key.')
  }

  throw new Error(
    `Missing required Supabase environment variable(s): ${missingVariables.join(', ')}. Add them to .env.local and restart the Next.js development server.`,
  )
}
