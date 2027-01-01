import { LocateFixed } from 'lucide-react'
import { SectionCard } from '@/components/page-header'
import { RouteLink as Link } from '@/components/ui/route-link'
import { formatDateTime } from '@/lib/format'
import { ScanTag } from './scan-tag'

export type LabUnit = {
  id: string; institution_id: string; campus: string; name: string; location: string; under_repair: boolean
  floor_name: string | null; grid_ref: string | null; due: string | null; due_at: string | null
  status: 'open' | 'submitted' | null; unassigned: boolean; low: number; deliveries: number
}
const squares = Array.from({ length: 36 }, (_, i) => 'ABCDEF'[i % 6] + (Math.floor(i / 6) + 1))

export function LabMap({ units }: { units: LabUnit[] }) {
  const floors = new Map<string, LabUnit[]>()
  for (const unit of units) {
    if (!unit.floor_name || !unit.grid_ref) continue
    const key = unit.institution_id + unit.floor_name
    const list = floors.get(key) ?? []
    list.push(unit)
    floors.set(key, list)
  }
  return <SectionCard id="map" title="Floor plans" icon={<LocateFixed/>}
    description="Assign a floor and grid square in each equipment passport. Each square can contain several units."
    actions={<ScanTag units={units.map(({ id, name }) => ({ id, name }))}/>}
    bodyClassName="space-y-3 text-sm">
    {!floors.size && <p className="text-ink-muted">No floor plans yet. Choose a unit below to place the first marker.</p>}
    {Array.from(floors, ([key, rows]) => {
      const bySquare = new Map<string, LabUnit[]>()
      for (const r of rows) {
        const position = r.grid_ref!
        const matches = bySquare.get(position) ?? []
        matches.push(r)
        bySquare.set(position, matches)
      }
      return <details key={key} className="group rounded-xl border border-line px-3">
        <summary className="cursor-pointer py-4 font-semibold">{rows[0].campus} · {rows[0].floor_name} ({rows.length})</summary>
        <div className="grid items-start gap-4 pb-4 md:grid-cols-[minmax(0,1fr)_1.2fr]">
          <div className="grid grid-cols-6 gap-1">
            {squares.map(cell => {
              const matches = bySquare.get(cell)
              return matches ? <a key={cell} href={'#cell-' + matches[0].id}
                aria-label={cell + ' · ' + matches.map(r => r.name).join(', ')}
                className="grid min-h-11 place-items-center rounded-md bg-navy text-xs font-semibold text-emphasis transition-colors hover:bg-link hover:text-white">
                {cell}
              </a> : <span key={cell} className="grid min-h-11 place-items-center rounded-md bg-canvas text-xs text-ink-muted">{cell}</span>
            })}
          </div>
          <ul className="divide-y divide-line">
            {Array.from(bySquare, ([cell, matches]) => <li key={cell} id={'cell-' + matches[0].id} className="scroll-mt-5 rounded-lg target:bg-teal-soft">
              {matches.map(r => <Link key={r.id} href={'/equipment?id=' + r.id} className="flex min-h-12 items-center gap-3 p-2 hover:text-link">
                <strong>{cell}</strong>
                <span>{r.name} · {r.location}
                  {r.under_repair && <span className="block text-xs text-status-maintenance">Maintenance</span>}
                  {r.due_at && <span className="block text-xs text-ink-muted">Report due {formatDateTime(r.due_at)}</span>}
                </span>
              </Link>)}
            </li>)}
          </ul>
        </div>
      </details>
    })}
  </SectionCard>
}
