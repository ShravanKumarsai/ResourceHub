export const targets = {LCP:2500, INP:200, CLS:0.1, TTFB:undefined} as const
export type Vital = keyof typeof targets
export const vitals = Object.keys(targets) as Vital[]
export const regions = ['India', 'Outside India', 'Unspecified'] as const
const routes = ['home','explore','universities','resources','student','owner','institution','access','projects','other'] as const
const devices = ['phone', 'tablet', 'desktop'] as const
export type Sample = Partial<Record<Vital,number>> & {
  route?: typeof routes[number]
  device?: typeof devices[number]
  region?: typeof regions[number]
}

export function groupFor(path: string, width: number, region: string | null): Sample {
  const segment = path.split(/[?#]/)[0].split('/')[1] || 'home'
  return {
    route: routes.find(route => route === segment) ?? 'other',
    device: width < 600 ? 'phone' : width < 1024 ? 'tablet' : 'desktop',
    region: regions.find(name => name === region) ?? 'Unspecified',
  }
}

// Keep numeric timings and approved labels only. Drop Web Vitals IDs, attribution,
// DOM targets, URLs, query strings, user data and precise collection timestamps.
export function cleanSamples(input: unknown): Sample[] {
  if (!Array.isArray(input)) return []
  return input.slice(-100).flatMap(row => {
    const clean: Sample = {}
    for (const name of vitals) {
      const value = row?.[name]
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0)
        clean[name] = Number(value.toFixed(name === 'CLS' ? 4 : 0))
    }
    if (!Object.keys(clean).length) return []
    if (routes.includes(row.route)) clean.route = row.route
    if (devices.includes(row.device)) clean.device = row.device
    if (regions.includes(row.region)) clean.region = row.region
    return [clean]
  })
}

export function summarizeSamples(input: unknown) {
  const samples = cleanSamples(input)
  return vitals.map(name => {
    const values = samples.flatMap(s=>s[name] === undefined ? [] : [s[name]]).sort((a,b)=>a-b)
    return {name, count:values.length, p75:values[Math.ceil(values.length*0.75)-1] ?? null,
      unit:name==='CLS'?'score':'ms', target:targets[name] ?? null}
  })
}

export function summarizeGroups(input: unknown) {
  const groups = new Map<string, Sample[]>()
  for (const sample of cleanSamples(input)) {
    const label = [sample.route ?? 'home', sample.device ?? 'unknown', sample.region ?? 'Unspecified'].join(' · ')
    const group = groups.get(label) ?? []
    group.push(sample)
    groups.set(label, group)
  }
  return Array.from(groups, ([label, group]) => ({label, metrics: summarizeSamples(group)}))
}
