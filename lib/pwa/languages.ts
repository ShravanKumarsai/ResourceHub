export const languages = [
  { code: 'en', mode: 'lite', name: 'English' },
  { code: 'hi', mode: 'hi', name: 'हिन्दी' },
  { code: 'ta', mode: 'ta', name: 'தமிழ்' },
] as const

export function catalogueCopy(language: typeof languages[number]['code']) {
  return (english: string, hindi: string, tamil: string) =>
    language === 'ta' ? tamil : language === 'hi' ? hindi : english
}
