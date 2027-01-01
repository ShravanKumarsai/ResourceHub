import { cookies } from 'next/headers'

export async function readingPreferences() {
  const flags = (await cookies()).get('rh_reading')?.value || ''
  return { large: flags.includes('L'), quiet: flags.includes('Q'), data: flags.includes('D'), hindi: flags.includes('H'), tamil: flags.includes('T') }
}
