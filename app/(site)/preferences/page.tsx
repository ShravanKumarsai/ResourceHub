import { readingPreferences } from '@/lib/pwa/preferences'
import { ReadingSettings } from './settings'

export default async function Preferences({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const settings = await readingPreferences()
  return <ReadingSettings initial={settings} saved={(await searchParams).saved === '1'} />
}
