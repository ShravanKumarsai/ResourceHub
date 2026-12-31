export type ReaderSettings = {
  large: boolean
  dataSaver: boolean
  quiet: boolean
  hindi: boolean
}
export const preferenceCookie = 'rh_reading'
export function readSettings(flags = ''): ReaderSettings {
  const items = flags.split('.')
  return {
    large: items.includes('large'),
    dataSaver: items.includes('lite'),
    quiet: items.includes('quiet'),
    hindi: items.includes('hi'),
  }
}

export function saveSettings(settings: ReaderSettings) {
  return [
    settings.large && 'large',
    settings.dataSaver && 'lite',
    settings.quiet && 'quiet',
    settings.hindi && 'hi',
  ]
    .filter(Boolean)
    .join('.')
}
