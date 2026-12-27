export const targets = {LCP:2500, INP:200, CLS:0.1, TTFB:undefined} as const
export type Vital = keyof typeof targets
export const vitals = Object.keys(targets) as Vital[]
export type Sample = Partial<Record<Vital,number>>

// Drop everything except numeric timings, including Web Vitals IDs, attribution,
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
    return Object.keys(clean).length ? [clean] : []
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
