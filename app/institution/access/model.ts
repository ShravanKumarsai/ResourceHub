export type RosterEntry = { academic_year?: number | null; email: string; student_id: string; department: string; valid_until: string }
export type Application = {
  id: string
  kind: 'student' | 'researcher' | 'visit' | 'institution'
  user_id: string
  institution_id: string | null
  home_id: string | null
  resource_id: string | null
  resource_name?: string | null
  display_name: string | null
  email: string
  history?: { document_changed?: boolean; stage: string; previous: string; note: string | null; changed_at: string; previous_details: Record<string, string> | null }[]
  independent?: boolean
  appeal_by?: string | null
  training?: boolean
  at_risk?: { id: string; name: string; starts_at: string }[] | null
  status: 'correction' | 'pending' | 'endorsed' | 'approved' | 'withdrawn' | 'revoked' | 'rejected'
  created_at: string
  valid_from: string | null
  valid_until: string | null
  note: string | null
  details: Partial<Record<'student_id' | 'department' | 'year' | 'project_id' | 'project' | 'proposal' | 'affiliation' | 'orcid' | 'experience' | 'funding' | 'name' | 'description' | 'domain' | 'website' | 'city', string>>
  document_path: string | null
  roster_match: boolean
}

export type AdminData = {
  count: number
  counts: Record<'requests' | 'visits' | 'grants', number>
  applications: Application[]
  roster: RosterEntry[]
  busy: string[]
  partnerships: {
    id: string
    from_id: string
    to_id: string
    status: 'pending' | 'active' | 'rejected' | 'revoked'
  }[]
  events: { actor: string | null; email: string | null; application_id: string | null; action: string; created_at: string; note: string | null }[]
  totals: { kind: string; count: number; hours: number }[]
  affected: { booking_id: string; resource_id: string; starts_at: string; status: string }[]
}

export function reviewStage(app: Application, campus: string) {
  if (app.kind === 'institution') return null
  if (app.home_id === campus && app.kind === 'visit' && app.status === 'pending') return 'endorse'
  if (app.institution_id !== campus) return null
  if (app.status === 'approved') return 'revoke'
  if (app.kind === 'visit') return app.status === 'endorsed' ? 'approve' : null
  return app.status === 'pending' ? 'approve' : null
}

export function rosterEntry(row: RosterEntry, today: string, label = 'Student') {
  const email = row.email.toLowerCase().trim()
  const student_id = row.student_id.trim()
  const department = row.department.trim()
  const valid_until = row.valid_until.trim()
  if (!/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(email) || email.length > 254) {
    throw new Error(label + ' needs a valid email.')
  }
  if (!student_id || student_id.length > 80 || !department || department.length > 120 ||
      /[\u0000-\u001f\ufffd]/.test(email + student_id + department)) {
    throw new Error(label + ' needs a student ID and department on a single line.')
  }
  const date = new Date(valid_until)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valid_until) || !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== valid_until || valid_until < today) {
    throw new Error(label + ' needs an unexpired end date in YYYY-MM-DD format.')
  }
  if (row.academic_year != null && (!Number.isInteger(row.academic_year) || row.academic_year < 1 || row.academic_year > 12)) {
    throw new Error(label + ' needs a study year from 1 to 12.')
  }
  const year = row.academic_year == null ? {} : { academic_year: row.academic_year }
  return { email, student_id, department, valid_until, ...year }
}

export const rosterHeader = 'email,student_id,department,valid_until'
export const maxRosterBytes = 256 * 1024

// One enrollment per line. Allow comma and doubled quotes inside quoted fields.
function fields(line: string, count: number) {
  const cells = line.match(/(?:^|,)(?:"(?:[^"]|"")*"|[^",]*)(?=,|$)/g) ?? []
  if (cells.length !== count || cells.join('') !== line) throw new Error('Use the template columns and double quotes around any commas.')
  return cells.map((raw, i) => {
    const cell = i === 0 ? raw : raw.slice(1)
    return cell.startsWith('"') ? cell.slice(1, -1).replaceAll('""', '"') : cell
  })
}

export const yearHeader = rosterHeader + ',academic_year'

export function readRoster(csv: string, today: string) {
  if (new TextEncoder().encode(csv).length > maxRosterBytes) throw new Error('Use a UTF-8 CSV up to 256 KB.')
  const lines = csv.trim().split(/\r\n?|\n/).filter(line => line.trim())
  const header = lines.shift() ?? ''
  const size = header.split(',').length
  if (size !== 4 && size !== 5) throw new Error('Use the column names and order in the CSV template.')
  const expected = size === 5 ? yearHeader : rosterHeader
  if (fields(header, size).join(',').toLowerCase() !== expected) throw new Error('Use the column names and order in the CSV template.')
  if (!lines.length || lines.length > 500) throw new Error('Include 1 to 500 students per import.')
  const addresses = new Map<string, number>()
  const ids = new Map<string, number>()
  const issues: string[] = []
  const rows: RosterEntry[] = []
  lines.forEach((line, index) => {
    const number = index + 1
    try {
      const [email, student_id, department, valid_until, year] = fields(line, size)
      const entry = rosterEntry({
        email, student_id, department, valid_until,
        academic_year: year?.trim() ? Number(year) : undefined,
      }, today)
      const duplicate = addresses.get(entry.email) ?? ids.get(entry.student_id)
      if (duplicate) throw new Error('Email or ID already used by student ' + duplicate + '.')
      addresses.set(entry.email, number)
      ids.set(entry.student_id, number)
      rows.push(entry)
    } catch (error) {
      issues.push('Student ' + number + ' — ' + (error instanceof Error ? error.message : 'Invalid entry.'))
    }
  })
  if (issues.length) throw new Error(issues.length + ' invalid entries. ' + issues.slice(0, 12).join(' '))
  return rows
}
