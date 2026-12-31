'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, ChevronLeft, ChevronRight } from 'lucide-react'
import { loadManagedHandoverHistory, type HandoverHistoryFilters, type ManagerHandover } from '@/app/bookings/handover-history'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { NativeSelect } from '@/components/ui/native-select'
import { formatDateTime } from '@/lib/format'
import { ServiceNotes } from './service-notes'
import { RepairDialog } from './repair-dialog'
import { InspectionDialog } from './inspection-dialog'
import { Input } from '@/components/ui/input'

const INITIAL_FILTERS: HandoverHistoryFilters = {
  review: 'all',
  resourceId: '',
  institutionId: '',
  studentUserId: '',
  bookingId: '',
  fromDate: '',
  toDate: '',
  returnStatus: 'all',
  completion: 'all',
  sort: 'newest',
  page: 0,
}

function formatAt(value: string | null) {
  return value ? formatDateTime(value) : 'Not recorded'
}

function PrivatePhoto({ url, label }: { url: string; label: string }) {
  const [photo, setPhoto] = useState<string | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    let preview: string | undefined
    async function load() {
      // The evidence route rechecks access and validates the bytes, then serves a
      // download. Preview only its verified raster formats in this open dialog.
      const response = await fetch(url, {
        cache: 'no-store', signal: controller.signal, mode: 'same-origin', redirect: 'error',
      })
      const format = response.headers.get('content-disposition')?.match(/\.(jpg|png|webp)"$/)?.[1]
      if (!response.ok || !format) {
        await response.body?.cancel()
        throw new Error('Photo unavailable')
      }
      const file = await response.blob()
      if (controller.signal.aborted) return
      preview = URL.createObjectURL(file.slice(0, file.size, format === 'jpg' ? 'image/jpeg' : 'image/' + format))
      setPhoto(preview)
    }
    load().catch(() => { if (!controller.signal.aborted) setPhoto('') })
    return () => {
      controller.abort()
      if (preview) URL.revokeObjectURL(preview)
    }
  }, [url])
  if (!photo) return <p className="p-3 text-xs" role="status">{photo === null ? 'Loading photo…' : 'Preview unavailable. Open the original attachment instead.'}</p>
  // eslint-disable-next-line @next/next/no-img-element -- Private object URL must stay on this device.
  return <img src={photo} alt={label} className="h-full w-full object-contain" onError={() => setPhoto('')} />
}

function PhotoColumn({ label, report }: { label: string; report: NonNullable<ManagerHandover['checkOut']> }) {
  const [index, setIndex] = useState(0)
  const current = report.evidence[index] ?? report.evidence[0]
  return <figure className="grid min-w-0 content-start gap-2">
    <figcaption className="text-sm font-medium">{label} · {report.rating.replace(/_/g, ' ')}</figcaption>
    <div className="grid h-[32dvh] place-items-center overflow-hidden rounded-lg bg-canvas sm:h-[48dvh]">
      <PrivatePhoto key={current.path} url={current.url} label={label + ' condition photo ' + (index + 1)} />
    </div>
    {report.evidence.length > 1 && <NativeSelect aria-label={label + ' attachment'} value={index} onChange={e => setIndex(Number(e.target.value))}>
      {report.evidence.map(({ path }, i) => <option key={path} value={i}>File {i + 1} of {report.evidence.length}</option>)}
    </NativeSelect>}
    <a className="text-link text-xs underline" href={current.url}>Download {label.toLowerCase()} file</a>
  </figure>
}

function conditionDetails(label: string, value: ManagerHandover['checkOut'], review: ManagerHandover['checkoutReview']) {
  if (!value) return null
  return (
    <section className="rounded-lg bg-canvas p-3">
      <h3 className="text-sm font-semibold">{label} condition</h3>
      <p className="text-ink-muted mt-1 text-xs">Student · {value.rating.replace(/_/g, ' ')}</p>
      <p className="text-ink-muted mt-1 text-xs">Checklist: {value.checklist.join(', ')}</p>
      {value.notes ? (
        <p className="text-ink-muted mt-2 whitespace-pre-wrap text-xs">
          Comments: {value.notes}
        </p>
      ) : null}
      {value.unavailableEvidence > 0 && <p className="mt-2 text-xs">Some attachments are unavailable. Refresh the history to retry.</p>}
      {value.evidence.length ? (
        <ul className="mt-2 flex flex-wrap gap-3 text-xs">
          {value.evidence.map((evidence, index) => (
            <li key={evidence.path}>
              <a
                href={evidence.url}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-teal underline underline-offset-2"
              >
                Open {label.toLowerCase()} evidence {index + 1}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      {review && (
        <div className="mt-3 border-t pt-2 text-xs">
          <p className="font-semibold">Manager · {review.rating.replace(/_/g, ' ')}</p>
          {review.rating !== value.rating && <p className="mt-1 font-medium text-status-rejected">Condition differs from student report</p>}
          {review.notes && <p className="mt-1 whitespace-pre-wrap">{review.notes}</p>}
          <p className="mt-1 text-ink-muted">{label === 'Return' ? 'Return confirmed' : 'Checkout verified'} · {formatAt(review.at)}</p>
        </div>
      )}
    </section>
  )
}

function HandoverCard({ record, now, inspect, repair }: { record: ManagerHandover; now: number; inspect: () => void; repair: () => void }) {
  const pending = record.checkedInAt ? !record.returnReview : !record.checkoutReview
  const report = record.checkedInAt ? record.checkIn : record.checkOut
  const overdue = !record.checkedInAt && Date.parse(record.deadline) < now
  const attentionRequired = record.lateFlagCount >= record.lateFlagThreshold
  const returnLabel = record.checkedInAt
    ? record.returnedOnTime
      ? 'Returned on time'
      : 'Returned late'
    : overdue
      ? 'Overdue · Awaiting return'
      : 'Awaiting return'

  return (
    <article className="border-line wrap-anywhere rounded-xl border bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow">{record.institutionName}</p>
          <h2 className="text-navy mt-1 text-base font-semibold">{record.resourceName}</h2>
          <p className="mt-1 text-xs text-ink-muted">Booking {record.bookingId}</p>
        </div>
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-medium ${
            record.returnedOnTime === false || overdue
              ? 'bg-status-rejected/10 text-status-rejected'
              : 'bg-surface text-ink-muted'
          }`}
        >
          {returnLabel}
        </span>
      </div>

      <dl className="mt-4 grid gap-x-6 gap-y-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <dt className="text-ink-muted">Student</dt>
          <dd className="text-ink mt-0.5 font-medium">{record.studentName}</dd>
          <dd className="text-ink-muted break-all">{record.studentEmail ?? record.studentUserId}</dd>
        </div>
        <div>
          <dt className="text-ink-muted">Scheduled booking</dt>
          <dd className="text-ink mt-0.5">
            {formatAt(record.scheduledStart)} – {formatAt(record.scheduledEnd)}
          </dd>
        </div>
        <div>
          <dt className="text-ink-muted">Return deadline</dt>
          <dd className="text-ink mt-0.5">{formatAt(record.deadline)}</dd>
        </div>
        <div>
          <dt className="text-ink-muted">Checked out at</dt>
          <dd className="text-ink mt-0.5">{formatAt(record.checkedOutAt)}</dd>
        </div>
        <div>
          <dt className="text-ink-muted">Returned at</dt>
          <dd className="text-ink mt-0.5">{formatAt(record.checkedInAt)}</dd>
        </div>
        <div>
          <dt className="text-ink-muted">Student late flags in institution</dt>
          <dd className="mt-0.5 flex items-center gap-1.5">
            {attentionRequired ? <AlertTriangle className="size-4 text-status-rejected" aria-hidden="true" /> : null}
            <span className={attentionRequired ? 'font-semibold text-status-rejected' : 'text-ink'}>
              {record.lateFlagCount} / {record.lateFlagThreshold}
              {attentionRequired ? ' — attention marker' : ''}
            </span>
          </dd>
        </div>
        {record.lateFlagAt ? (
          <div>
            <dt className="text-ink-muted">Late flag generated</dt>
            <dd className="text-ink mt-0.5">{formatAt(record.lateFlagAt)}</dd>
          </div>
        ) : null}
      </dl>

      {record.studentComments && record.studentComments !== record.checkIn?.notes ? (
        <p className="text-ink-muted mt-3 whitespace-pre-wrap text-sm">
          Student comments: {record.studentComments}
        </p>
      ) : null}
      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        {conditionDetails('Collection', record.checkOut, record.checkoutReview)}
        {conditionDetails('Return', record.checkIn, record.returnReview)}
      </div>
      {!!record.checkOut?.evidence.length && !!record.checkIn?.evidence.length && <Dialog>
        <DialogTrigger render={<Button className="mt-3" variant="outline" />}>Compare condition photos</DialogTrigger>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-4xl">
          <DialogTitle>Compare condition photos</DialogTitle>
          <DialogDescription>Compare the same area at collection and return. Documents are download only.</DialogDescription>
          <div className="grid grid-cols-2 gap-3">
            <PhotoColumn label="Collection" report={record.checkOut} />
            <PhotoColumn label="Return" report={record.checkIn} />
          </div>
        </DialogContent>
      </Dialog>}
      {record.checkedInAt && !record.checkoutReview && <p className="mt-3 text-xs text-ink-muted">Checkout was not verified before the return.</p>}
      {record.repairStartedAt ? (
        <section className={`mt-4 rounded-lg p-4 text-sm ${record.repairFinishedAt ? 'bg-status-approved-bg text-status-approved' : 'bg-status-maintenance-bg text-status-maintenance'}`}>
          <ServiceNotes booking={record.bookingId} complete={!!record.repairFinishedAt} />
          {record.repairFinishedAt ? <>
            <h3 className="font-semibold text-status-approved">Repair completed · {formatAt(record.repairFinishedAt)}</h3>
            <p className="mt-1 whitespace-pre-wrap">{record.repairSummary}</p>
            <p className="mt-2 text-xs">Started {formatAt(record.repairStartedAt)}</p>
          </> : <>
            <h3 className="font-semibold text-status-maintenance">Under maintenance · {formatAt(record.repairStartedAt)}</h3>
            <p className="mt-1">Bookings and checkout are paused until repairs are complete.</p>
            {!record.ownBooking && <Button className="mt-3" onClick={repair}>Complete repair</Button>}
          </>}
        </section>
      ) : record.returnReview && !record.ownBooking &&
        (record.returnReview.rating === 'damaged' || record.checkIn?.rating === 'damaged') && (
          <Button className="mt-4" variant="outline" onClick={repair}>Start maintenance</Button>
        )}
      {pending && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm">
          {record.ownBooking ? <p>You cannot review your own booking.</p>
            : !report ? <p role="alert">Student report unavailable. Refresh to retry.</p>
            : <>
              <p>{record.checkedInAt ? 'Student reported a return. Inspect the resource before confirming.' : 'Check the resource with the student at collection.'}</p>
              <Button onClick={inspect}>{record.checkedInAt ? 'Confirm return' : 'Verify checkout'}</Button>
            </>}
        </div>
      )}
    </article>
  )
}

export function ManagerHandoverHistory() {
  const [repair, setRepair] = useState<ManagerHandover | null>(null)
  const [inspection, setInspection] = useState<ManagerHandover | null>(null)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15000)
    return () => window.clearInterval(timer)
  }, [])
  const [filters, setFilters] = useState(INITIAL_FILTERS)
  const [resources, setResources] = useState<
    Array<{ id: string; name: string; institutionId: string; institutionName: string }>
  >([])
  const [handovers, setHandovers] = useState<ManagerHandover[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  async function loadPage(nextFilters: HandoverHistoryFilters) {
    if (nextFilters.fromDate && nextFilters.toDate && nextFilters.fromDate > nextFilters.toDate) {
      setError('The end date must be on or after the start date.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const result = await loadManagedHandoverHistory(nextFilters)
      setResources(result.resources)
      setHandovers(result.handovers)
      setTotal(result.total)
      setFilters(nextFilters)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Handover history could not be loaded.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const initialFilters: HandoverHistoryFilters = {
      ...INITIAL_FILTERS,
      review: params.get('review') === 'pending' ? 'pending' : params.get('review') === 'repairs' ? 'repairs' : 'all',
      resourceId: params.get('resourceId') ?? '',
      studentUserId: params.get('studentUserId') ?? '',
      bookingId: params.get('bookingId') ?? '',
    }
    void loadPage(initialFilters)
  }, [])

  const institutionIds = [...new Set(resources.map((resource) => resource.institutionId))]
  const filteredResources = resources.filter(
    (resource) => !filters.institutionId || resource.institutionId === filters.institutionId,
  )
  const pageCount = Math.max(1, Math.ceil(total / 25))

  function updateFilter<K extends keyof HandoverHistoryFilters>(
    key: K,
    value: HandoverHistoryFilters[K],
  ) {
    setFilters((current) => ({ ...current, [key]: value, page: 0 }))
  }

  function applyFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void loadPage({ ...filters, page: 0 })
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Handover history"
        description="Verify collection when a student checks out. Confirm receipt and condition when they return the resource." />

      <div className="flex flex-wrap items-center gap-2">
        {([['all','All records'],['pending','Needs review'],['repairs','Under maintenance'],['confirmed','Returns confirmed']] as const).map(([review, label]) => (
          <Button key={review} variant={filters.review === review ? 'default' : 'outline'} size="sm"
            disabled={loading} aria-pressed={filters.review === review}
            onClick={() => void loadPage({ ...filters, review, page: 0 })}>{label}</Button>
        ))}
        <Button variant="ghost" size="sm" disabled={loading} onClick={() => void loadPage(filters)}>Refresh</Button>
      </div>
      <details className="surface-panel p-4">
        <summary className="cursor-pointer text-sm font-semibold">Filter handovers</summary>
      <form className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1 duration-150" onSubmit={applyFilters}>
        {institutionIds.length > 1 ? (
          <div>
            <label htmlFor="handover-institution" className="mb-1.5 block text-xs font-medium">Institution</label>
            <NativeSelect
              id="handover-institution"
              value={filters.institutionId}
              onChange={(event) => {
                updateFilter('institutionId', event.target.value)
                updateFilter('resourceId', '')
              }}
            >
              <option value="">All institutions</option>
              {institutionIds.map((id) => (
                <option key={id} value={id}>
                  {resources.find((resource) => resource.institutionId === id)?.institutionName ?? id}
                </option>
              ))}
            </NativeSelect>
          </div>
        ) : null}
        <div>
          <label htmlFor="handover-resource" className="mb-1.5 block text-xs font-medium">Resource</label>
          <NativeSelect
            id="handover-resource"
            value={filters.resourceId}
            onChange={(event) => updateFilter('resourceId', event.target.value)}
          >
            <option value="">All managed resources</option>
            {filteredResources.map((resource) => (
              <option key={resource.id} value={resource.id}>{resource.name}</option>
            ))}
          </NativeSelect>
        </div>
        <div>
          <label htmlFor="handover-student" className="mb-1.5 block text-xs font-medium">Student / user ID</label>
          <Input
            id="handover-student"
            value={filters.studentUserId}
            onChange={(event) => updateFilter('studentUserId', event.target.value.trim())}
            placeholder="Student UUID"
          />
        </div>
        <div>
          <label htmlFor="handover-booking" className="mb-1.5 block text-xs font-medium">Booking reference</label>
          <Input
            id="handover-booking"
            value={filters.bookingId}
            onChange={(event) => updateFilter('bookingId', event.target.value.trim())}
            placeholder="Booking UUID"
          />
        </div>
        <div>
          <label htmlFor="handover-from" className="mb-1.5 block text-xs font-medium">From date</label>
          <Input id="handover-from" type="date" value={filters.fromDate} onChange={(event) => updateFilter('fromDate', event.target.value)} />
        </div>
        <div>
          <label htmlFor="handover-to" className="mb-1.5 block text-xs font-medium">To date</label>
          <Input id="handover-to" type="date" value={filters.toDate} onChange={(event) => updateFilter('toDate', event.target.value)} />
        </div>
        <div>
          <label htmlFor="handover-timeliness" className="mb-1.5 block text-xs font-medium">Return timing</label>
          <NativeSelect
            id="handover-timeliness"
            value={filters.returnStatus}
            onChange={(event) => updateFilter('returnStatus', event.target.value as HandoverHistoryFilters['returnStatus'])}
          >
            <option value="all">On time and late</option>
            <option value="on_time">On time</option>
            <option value="late">Late</option>
          </NativeSelect>
        </div>
        <div>
          <label htmlFor="handover-completion" className="mb-1.5 block text-xs font-medium">Completion</label>
          <NativeSelect
            id="handover-completion"
            value={filters.completion}
            onChange={(event) => updateFilter('completion', event.target.value as HandoverHistoryFilters['completion'])}
          >
            <option value="all">All student reports</option>
            <option value="completed">Return reported</option>
            <option value="outstanding">Checked out</option>
          </NativeSelect>
        </div>
        <div>
          <label htmlFor="handover-sort" className="mb-1.5 block text-xs font-medium">Sort</label>
          <NativeSelect
            id="handover-sort"
            value={filters.sort}
            onChange={(event) => updateFilter('sort', event.target.value as HandoverHistoryFilters['sort'])}
          >
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="latest_return">Latest return</option>
          </NativeSelect>
        </div>
        <div className="sm:col-span-2 lg:col-span-4">
          <Button type="submit" disabled={loading}>{loading ? 'Loading…' : 'Apply filters'}</Button>
          <Button type="button" variant="ghost" disabled={loading} onClick={() => void loadPage(INITIAL_FILTERS)}>Clear filters</Button>
        </div>
      </form>
      </details>
      {repair && <RepairDialog record={repair} close={() => setRepair(null)} saved={() => {
        setRepair(null)
        const page = filters.review === 'repairs' && handovers.length === 1 ? Math.max(0, filters.page - 1) : filters.page
        void loadPage({ ...filters, page })
      }} />}
      {inspection && <InspectionDialog record={inspection} close={() => setInspection(null)} saved={() => {
        setInspection(null)
        const page = filters.review === 'pending' && handovers.length === 1 ? Math.max(0, filters.page - 1) : filters.page
        void loadPage({ ...filters, page })
      }} />}

      {error ? (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
          <Button className="ml-3" variant="outline" size="sm" onClick={() => void loadPage(filters)}>Retry</Button>
        </div>
      ) : loading ? (
        <p role="status" className="text-ink-muted text-sm">Loading handover history…</p>
      ) : handovers.length ? (
        <>
          <p className="text-ink-muted text-sm">{total} {total === 1 ? 'handover record' : 'handover records'}</p>
          <div className="space-y-4">
            {handovers.map((record) => <HandoverCard key={record.id} record={record} now={now} inspect={() => setInspection(record)} repair={() => setRepair(record)} />)}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              variant="outline"
              disabled={loading || filters.page === 0}
              onClick={() => void loadPage({ ...filters, page: filters.page - 1 })}
            >
              <ChevronLeft aria-hidden="true" /> Previous
            </Button>
            <span className="text-ink-muted text-xs">Page {filters.page + 1} of {pageCount}</span>
            <Button
              variant="outline"
              disabled={loading || (filters.page + 1) * 25 >= total}
              onClick={() => void loadPage({ ...filters, page: filters.page + 1 })}
            >
              Next <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        </>
      ) : (
        <p className="border-line rounded-xl border bg-white p-6 text-sm text-ink-muted">
          No handover records match these filters.
        </p>
      )}
    </div>
  )
}
