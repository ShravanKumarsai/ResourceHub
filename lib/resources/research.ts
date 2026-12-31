export type Brand = {
  institution_id: string
  accent: 'orange' | 'blue' | 'green' | 'purple'
  motto: string
  latitude: number | null
  longitude: number | null
}
export type Lab = {
  id: string
  institution_id: string
  name: string
  department: string
  services: string
  operators: string
  certifications: string
  instructions: string
  verified_at: string
}
export type Capability = {
  resource_id: string
  lab_id: string
  method: string
  samples: string
  resolution: string
}
export type ResearchDirectory = { brands: Brand[]; labs: Lab[]; capabilities: Capability[] }
export type Point = { latitude: number; longitude: number }

export function coordinates(brand?: Brand): Point | null {
  if (brand?.latitude == null || brand.longitude == null) return null
  return { latitude: brand.latitude, longitude: brand.longitude }
}

export function distanceKm(a: Point | null, b: Point | null) {
  if (!a || !b) return null
  const radians = Math.PI / 180
  const h =
    Math.sin(((a.latitude - b.latitude) * radians) / 2) ** 2 +
    Math.cos(a.latitude * radians) *
      Math.cos(b.latitude * radians) *
      Math.sin(((a.longitude - b.longitude) * radians) / 2) ** 2
  return Math.round(12742 * Math.asin(Math.sqrt(Math.min(1, h))))
}

// Explainable suggestions. Method matches are leads, never evidence of
// sample compatibility, a required precision or permission to use equipment.
const topics = [
  [
    'Surface imaging',
    /\b(surface|topography|morphology|microstructure|roughness)\b/,
    /\b(sem|afm|scanning electron|atomic force|profilomet\w*|topography|morphology)\b/,
  ],
  [
    'Chemical identification',
    /\b(chemical|compound|polymer|molecule|composition|molecular|spectra)\w*\b/,
    /\b(ftir|raman|spectro\w*|chromatograph\w*)\b/,
  ],
  [
    'Mechanical testing',
    /\b(strength|stress|strain|tension|tensile|load|compress\w*)\b/,
    /\b(utm|universal testing|tensile|compress\w*|hydraulic)\b/,
  ],
  [
    'Rapid prototyping',
    /\b(prototype|prototyping|print|3d|additive)\b/,
    /\b(3d print\w*|additive manufacturing|rapid prototyp\w*)\b/,
  ],
  ['Elemental analysis', /\b(elemental|alloy|metal|metals|impurities)\b/, /\b(xrf|eds|edx|icp|elemental)\b/],
  [
    'Events',
    /\b(event|seminar|conference|lecture|talk|presentation|workshop)\w*\b/,
    /\b(auditorium|lecture hall|conference room|seminar hall)\b/,
  ],
] as const
const ignore = new Set(
  'a an and are as at be can do find for from help how i in is it me my need of on or please sample samples that the this to use want where which with would'.split(
    ' ',
  ),
)
export function recommend(query: string, title: string, details: string) {
  const q = query.toLowerCase().slice(0, 160)
  const name = title.toLowerCase()
  const body = name + ' ' + details.toLowerCase()
  const words = [...new Set(q.match(/[\p{L}\p{N}]+/gu) ?? [])].filter((w) => !ignore.has(w))
  const matches = words.filter((word) => body.includes(word))
  const suggestions = topics
    .filter(([, need, evidence]) => need.test(q) && evidence.test(body))
    .map(([label]) => label)
  const score = suggestions.length * 4 + matches.reduce((sum, word) => sum + (name.includes(word) ? 3 : 1), 0)
  return { score, reasons: [...suggestions, ...matches].slice(0, 4) }
}
