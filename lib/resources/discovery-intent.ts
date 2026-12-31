// Parse only explicit phrases. Quoted queries and model numbers stay literal.
export function discoveryIntent(input: string, today: string) {
  let q = input.normalize('NFKC').replace(/\s+/gu, ' ').trim().slice(0, 140)
  let day = '', city = '', max = '', minutes = 0, open = false
  if (q.length > 2 && q.startsWith('"') && q.endsWith('"')) return { q:q.slice(1,-1), day, city, max, minutes, open }
  q = q.replace(/\b(today|tomorrow)\b/i, (_, when: string) => {
    day = when.toLowerCase() === 'today' ? today : new Date(Date.parse(today + 'T00:00:00Z') + 86400000).toISOString().slice(0,10)
    return ' '
  }).replace(/\b(under|below|up to|at most)\s*(?:₹|inr\s*|rs\.?\s*)?\s*(\d{1,8}(?:\.\d\d?)?)(?![\d.,])(?:\s*(?:rupees|inr))?(?:\s*(?:per|\/)\s*(?:hour|hr))?\b/i,
    (text, operator: string, value: string) => {
      const amount = Math.round(Number(value) * 100) - (/under|below/i.test(operator) ? 1 : 0)
      if (amount < 0) return text
      max = String(amount / 100)
      return ' '
    }).replace(/\bfor\s+(\d{1,4})\s*(hours?|hrs?|minutes?|mins?)\b/i, (text, quantity: string, unit: string) => {
      const duration = Number(quantity) * (/h/i.test(unit) ? 60 : 1)
      if (duration < 15 || duration > 1440 || duration % 15) return text
      minutes = duration
      return ' '
    }).replace(/\bavailable\b/i, () => { open = true; return ' ' })
    .replace(/(?:^|\s)near\s+([\p{L}\p{M} .'-]{2,90})$/iu, (_, place: string) => { city = place.trim(); return ' ' })
    .replace(/^(?:show me|where can i (?:find|book|use)|looking for)\s+/i,'').replace(/\s+/gu,' ').trim()
  return { q, day, city, max, minutes, open }
}
