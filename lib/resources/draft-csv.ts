export const CSV_HEADER = 'name,category,location,description'
export const MAX_CSV_BYTES = 64 * 1024
export const MAX_DRAFT_ROWS = 10

// Accept quoted commas, double quotes and multiline descriptions. Validate
// the entire file before the first save, both in the preview and on the server.
export function readDrafts(csv: string) {
  if (typeof csv !== 'string' || new TextEncoder().encode(csv).length > MAX_CSV_BYTES) {
    throw new Error('Use a UTF-8 CSV file up to 64 KB.')
  }
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  let closed = false
  const source = csv.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n') + '\n'
  if (/[\u0000\uFFFD]/.test(source)) throw new Error('Save the CSV as UTF-8 and try again.')
  for (let i = 0; i < source.length; i++) {
    const char = source[i]
    if (quoted) {
      if (char !== '"') field += char
      else if (source[i + 1] === '"') { field += '"'; i++ }
      else { quoted = false; closed = true }
    } else if (char === ',' || char === '\n') {
      row.push(field.trim())
      field = ''
      closed = false
      if (row.length > 4) throw new Error('Use exactly four columns. Put text containing commas in double quotes.')
      if (char === '\n') {
        if (row.length > 1 || row[0]) rows.push(row)
        row = []
        if (rows.length > MAX_DRAFT_ROWS + 1) throw new Error('Import up to 10 resources at a time.')
      }
    } else if (char === '"' && !field && !closed) quoted = true
    else if (char === '"' || closed) throw new Error('Check the double quotes in your CSV.')
    else field += char
  }
  if (quoted) throw new Error('A quoted field is missing its closing quote.')
  const header = rows.shift()
  if (header?.length !== 4 || header.join(',').toLowerCase() !== CSV_HEADER) {
    throw new Error('Use the column names and order from the template.')
  }
  if (!rows.length) throw new Error('Include at least one resource below the header.')
  const seen = new Set<string>()
  return rows.map(([name, category, location, description], index) => {
    const label = 'Resource ' + (index + 1)
    if (!name || name.length > 200 || !category || category.length > 120 || !location || location.length > 240) {
      throw new Error(label + ' needs a name (up to 200 characters), category (120) and location (240).')
    }
    if (!description || description.length < 20 || description.length > 10000) {
      throw new Error(label + ' needs a description of 20 to 10,000 characters.')
    }
    const key = JSON.stringify([name, location]).toLowerCase()
    if (seen.has(key)) throw new Error(label + ' repeats a name and location. Give each item a distinct name.')
    seen.add(key)
    return { name, category, location, description }
  })
}
