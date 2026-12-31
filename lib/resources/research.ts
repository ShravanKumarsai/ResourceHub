// Public listing text and campus-published facts are the only recommendation inputs.
const concepts = [
  { terms: /\b(sem|afm|scanning electron|atomic force)\b/i, related: 'surface imaging morphology topography microscopy' },
  { terms: /\b(ftir|raman|spectrometers?|spectroscopy)\b/i, related: 'chemical identification molecular spectroscopy' },
  { terms: /\b(xrd|x-ray diffraction)\b/i, related: 'crystal structure diffraction phase analysis' },
  { terms: /\b(3d print\w*|additive manufacturing)\b/i, related: 'rapid prototyping prototype fabrication' },
  { terms: /\b(hplc|gc-ms|chromatography)\b/i, related: 'compound separation chromatography' },
  { terms: /\b(microscopes?|microscopy)\b/i, related: 'microscope microscopy imaging' },
]

type Coordinates = { latitude: number | null; longitude: number | null }
export function distanceKm(a?: Coordinates, b?: Coordinates) {
  if (a?.latitude == null || a.longitude == null || b?.latitude == null || b.longitude == null) return null
  const radians = Math.PI / 180
  const h = Math.sin((b.latitude - a.latitude) * radians / 2) ** 2
    + Math.cos(a.latitude * radians) * Math.cos(b.latitude * radians)
    * Math.sin((b.longitude - a.longitude) * radians / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)))
}

function normalize(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()
}

export function researchMatch(input: {
  q: string; method: string; sample: string; precision: string
}, listing: {
  title: string; methods: string; samples: string; precision: string; overview: string
}) {
  const title = normalize(listing.title)
  const methods = normalize(listing.methods)
  if (input.precision && !normalize(listing.precision).includes(normalize(input.precision))) return null
  if (input.sample && !normalize(listing.samples).includes(normalize(input.sample))) return null
  const related = concepts.filter(c => c.terms.test(title + ' ' + methods)).map(c => c.related)
  const literal = [title, methods, listing.samples, listing.precision, listing.overview].map(normalize).join(' ')
  const reason = new Set<string>()
  let score = 0
  const method = normalize(input.method)
  if (method && !(title + ' ' + methods).includes(method)) {
    const concept = related.find(label => label.includes(method))
    if (!concept) return null
    reason.add('Related method · ' + concept)
  }
  const words = normalize(input.q).split(' ').filter(word => word && !/^(the|a|an|to|for|with|my|i|need|want|find|me|of)$/.test(word))
  for (const word of new Set(words)) {
    if (title.includes(word)) {
      score += 5
      reason.add('Instrument name')
    } else if (methods.includes(word)) {
      score += 3
      reason.add('Published methods')
    } else if (literal.includes(word)) {
      score += 2
      reason.add('Listing details')
    } else {
      const concept = related.find(label => label.includes(word))
      if (!concept) return null
      score += 1
      reason.add('Related method · ' + concept)
    }
  }
  return { score, reason: [...reason].join(' · ') }
}
