'use client'

import { useState } from 'react'
import { RouteLink as Link } from '@/components/ui/route-link'
import { Button, buttonVariants } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { Input } from '@/components/ui/input'
import { importDrafts } from '@/app/owner/resources/new/actions'
import { readDrafts, CSV_HEADER, MAX_CSV_BYTES } from '@/lib/resources/draft-csv'
import type { ResourceOwnerMembership } from '@/lib/types'

export function DraftImport({ memberships }: { memberships: ResourceOwnerMembership[] }) {
  const [membership, setMembership] = useState(memberships[0].id)
  const [preview, setPreview] = useState<{ csv: string; rows: ReturnType<typeof readDrafts> }>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [done, setDone] = useState<{ created: number; skipped: number }>()

  async function select(file?: File) {
    setPreview(undefined)
    setError('')
    if (!file) return
    setPending(true)
    try {
      if (file.size > MAX_CSV_BYTES) throw new Error('Use a file up to 64 KB.')
      const csv = await file.text()
      setPreview({ csv, rows: readDrafts(csv) })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read the CSV.')
    } finally {
      setPending(false)
    }
  }

  async function save() {
    if (!preview || pending) return
    setPending(true)
    setError('')
    try {
      setDone(await importDrafts(preview.csv, membership))
    } catch {
      setError('Import interrupted. Some drafts may have been saved. Check My resources, then retry the same file to skip previously saved items.')
    } finally {
      setPending(false)
    }
  }

  return (
    <section aria-label="CSV import" className="surface-panel space-y-5 p-5 text-sm leading-6">
      {done ? (
        <>
          <p role="status">{done.created} drafts created. {done.skipped} existing items skipped. Review safety, fees, approval rules and availability before publishing.</p>
          <Link href="/owner/resources" className={buttonVariants()}>Review resources</Link>
        </>
      ) : (
        <>
          <p>Use a UTF-8 CSV with up to 10 rows and 64 KB. Add a description of at least 20 characters to every row. Your existing items with the same name and location at this institution are skipped, including archived items.</p>
          <a className="inline-block font-medium text-teal underline" download="resourcehub-template.csv"
            href={'data:text/csv;charset=utf-8,' + encodeURIComponent(CSV_HEADER + '\r\n')}>Download CSV template</a>
          <label className="block">Institution
            <NativeSelect disabled={pending} value={membership} onChange={e => setMembership(e.target.value)}>
              {memberships.map(m => <option key={m.id} value={m.id}>{m.institutionName}</option>)}
            </NativeSelect>
          </label>
          <label className="block">Inventory CSV
            <Input type="file" accept=".csv,text/csv" disabled={pending} onChange={e => void select(e.target.files?.[0])} />
          </label>
          {preview && (
            <>
              <h2 className="font-semibold">Preview · {preview.rows.length} resources</h2>
              <ol className="divide-y divide-line">
                {preview.rows.map((row, i) => <li key={i} className="py-2 wrap-anywhere">
                  <strong>{row.name}</strong> · {row.location} · {row.category}
                  <p className="line-clamp-2 text-ink-muted">{row.description}</p>
                </li>)}
              </ol>
              <p>New drafts are private and unavailable. Review training, safety, costs and booking rules in the editor before publishing.</p>
              <Button size="lg" onClick={save} disabled={pending}>{pending ? 'Importing…' : 'Create drafts'}</Button>
            </>
          )}
          {error && <p role="alert" className="text-status-rejected">{error}</p>}
        </>
      )}
    </section>
  )
}
