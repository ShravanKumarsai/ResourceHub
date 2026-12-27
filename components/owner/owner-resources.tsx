'use client'

import { RouteLink as Link } from '@/components/ui/route-link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Archive, ArchiveRestore, Copy, FileUp, Layers, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState, PageHeader } from '@/components/page-header'
import { ConfirmAction } from '@/components/app/confirm-action'
import { ResourceImage } from '@/components/resource/resource-image'
import { AvailabilityBadge } from '@/components/status-badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import {
  archiveResource,
  deleteResource,
  restoreResource,
  updateResourceListing,
} from '@/app/owner/resources/actions'
import { duplicateDraft } from '@/app/owner/resources/new/actions'
import { AVAILABILITY_LABEL, formatPrice } from '@/lib/format'
import type { Resource, Availability } from '@/lib/types'

export function OwnerResources({ resources }: { resources: Resource[] }) {
  const router = useRouter()
  const [updating, setUpdating] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [scope, setScope] = useState('all')
  const visible = resources.filter(r => {
    const state = r.archivedAt ? 'archived' : r.listed ? 'published' : 'draft'
    return (scope === 'all' || state === scope) &&
      [r.name, r.category, r.location, r.institution].join(' ').toLowerCase().includes(search.trim().toLowerCase())
  })

  async function remove(id: string) {
    if (updating) return
    setUpdating(id)
    try {
      const result = await deleteResource(id)
      if (result.error) return void toast.error(result.error, { duration: 8000 })
      if (result.warning) toast.warning(result.warning, { duration: 10000 })
      else toast.success('Resource deleted')
      router.refresh()
    } catch {
      toast.error('Could not verify deletion. Refresh your resources before retrying.')
    } finally {
      setUpdating(null)
    }
  }

  async function update(resourceId: string, values: { listed?: boolean; availability?: Availability }) {
    setUpdating(resourceId)
    try {
      await updateResourceListing(resourceId, values)
      router.refresh()
      toast.success(values.availability ? 'Availability updated' : values.listed ? 'Resource published' : 'Resource unlisted')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update this resource.')
    } finally {
      setUpdating(null)
    }
  }

  async function duplicate(id: string) {
    if (updating) return
    setUpdating(id)
    try {
      const copy = await duplicateDraft(id)
      if (!copy) throw new Error('Resource unavailable.')
      if (copy.skipped) {
        toast.info('A copy already exists at this location. Rename it before making another copy.')
        router.refresh()
      } else {
        toast.success('Private draft created. Review training, availability and fees before publishing.')
        router.push('/owner/resources/' + copy.id)
      }
    } catch {
      toast.error('Could not confirm the copy. Check your drafts before trying again.')
    } finally {
      setUpdating(null)
    }
  }

  async function changeArchiveState(resource: Resource) {
    const restoring = Boolean(resource.archivedAt)
    setUpdating(resource.id)
    try {
      if (restoring) {
        await restoreResource(resource.id)
        toast.success('Resource restored as a draft')
      } else {
        const result = await archiveResource(resource.id)
        if (result.error !== undefined) throw new Error(result.error)
        toast.success('Resource archived with its history')
      }
      router.refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update this resource.')
    } finally {
      setUpdating(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="My resources"
        description="Publish equipment, update availability or retire a listing."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/owner/resources/new/import" className={buttonVariants({ variant: 'outline' })}>
              <FileUp aria-hidden />
              Import CSV
            </Link>
            <Link href="/owner/resources/new" className={buttonVariants()}>
              <Plus aria-hidden />
              Add resource
            </Link>
          </div>
        }
      />

      {resources.length ? (
        <div className="grid min-w-0 gap-4">
          <div className="surface-panel flex flex-wrap items-center gap-3 p-3">
            <label className="relative min-w-0 grow basis-64">
              <Search aria-hidden className="absolute left-3.5 top-3 size-4 text-ink-muted" />
              <input type="search" aria-label="Search my resources" value={search} onChange={e => setSearch(e.target.value)}
                className="h-11 w-full rounded-lg border border-input bg-white pr-3 pl-10 text-sm" placeholder="Name, category or location" />
            </label>
            <NativeSelect aria-label="Listing status" className="w-auto bg-white" value={scope} onChange={e => setScope(e.target.value)}>
              <option value="all">All listings</option>
              <option value="published">Published</option>
              <option value="draft">Drafts</option>
              <option value="archived">Archived</option>
            </NativeSelect>
            <span role="status" className="text-ink-muted text-sm tabular-nums">{visible.length} of {resources.length}</span>
          </div>
          {!visible.length && <EmptyState icon={Search} title="No matching resources" description="Try another name or listing status."
            action={<Button variant="outline" onClick={() => { setSearch(''); setScope('all') }}>Clear filters</Button>} />}
          {visible.map((r) => (
            <article key={r.id} className="surface-panel grid min-w-0 overflow-hidden wrap-anywhere transition-colors focus-within:border-link lg:grid-cols-[minmax(140px,23%)_minmax(0,1fr)]">
              <div className="relative h-36 overflow-hidden bg-surface lg:h-full">
                <ResourceImage src={r.image} alt="" sizes="(min-width: 1024px) 25vw, 100vw" />
              </div>

              <div className="min-w-0 space-y-4 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="wrap-anywhere text-lg font-semibold">{r.name}</h2>
                      {r.archivedAt ? (
                        <span className="inline-flex h-6 items-center rounded-full bg-status-rejected-bg px-2.5 text-[11px] font-medium text-status-rejected">
                          Archived
                        </span>
                      ) : !r.listed ? (
                        <span className="inline-flex h-6 items-center rounded-full bg-surface px-2.5 text-[11px] font-medium text-ink-muted">
                          Draft
                        </span>
                      ) : null}
                    </div>
                    <p className="text-ink-muted mt-1 text-[13px]">{r.institution} · {r.category}</p>
                  </div>
                  <AvailabilityBadge underRepair={r.underRepair} availability={r.availability} />
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-muted">
                  <span className="rounded-full border border-line bg-surface px-2 py-1">{r.location}</span>
                  <span>{formatPrice(r.hourlyRate)}</span>
                  <span>·</span>
                  <span>{r.approval}</span>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row">
                  {r.underRepair ? (
                    <Link className="self-center text-sm font-medium text-teal underline underline-offset-4 sm:flex-1"
                      href={`/owner/handover?review=repairs&resourceId=${r.id}`}>Manage repairs</Link>
                  ) : <>
                    <label htmlFor={`avail-${r.id}`} className="sr-only">Availability for {r.name}</label>
                    <NativeSelect
                      id={`avail-${r.id}`}
                      value={r.availability}
                      disabled={updating !== null || Boolean(r.archivedAt)}
                      onChange={(e) => update(r.id, { availability: e.target.value as Availability })}
                      className="sm:flex-1"
                    >
                      {(Object.keys(AVAILABILITY_LABEL) as Availability[]).map((a) => (
                        <option key={a} value={a}>
                          {AVAILABILITY_LABEL[a]}
                        </option>
                      ))}
                    </NativeSelect>
                  </>}

                  <div className="flex gap-2 sm:w-[220px]">
                    {r.listed ? (
                      <ConfirmAction
                        title={`Unlist ${r.name}?`}
                        description="Students will no longer find the resource in search. Existing bookings and history are preserved."
                        action="unlist"
                        size="default"
                        className="flex-1"
                        disabled={updating !== null || Boolean(r.archivedAt)}
                        onConfirm={() => void update(r.id, { listed: false })}
                      >
                        Unlist
                      </ConfirmAction>
                    ) : (
                      <Button
                        variant="outline"
                        className="flex-1"
                        disabled={updating !== null || Boolean(r.archivedAt)}
                        onClick={() => void update(r.id, { listed: true })}
                      >
                        Publish
                      </Button>
                    )}
                    <Link
                      href={`/owner/resources/${r.id}`}
                      className={buttonVariants({ variant: 'outline' })}
                      aria-label={`Edit ${r.name}`}
                    >
                      <Pencil />
                      Edit
                    </Link>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 border-t border-line-muted pt-3">
                  {!r.archivedAt && (
                    <Button variant="outline" size="sm" aria-label={`Duplicate ${r.name} as draft`}
                      disabled={updating !== null} onClick={() => void duplicate(r.id)}>
                      <Copy aria-hidden /> Duplicate as draft
                    </Button>
                  )}
                  {r.archivedAt ? (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={updating !== null}
                      onClick={() => void changeArchiveState(r)}
                    >
                      <ArchiveRestore />
                      Restore as draft
                    </Button>
                  ) : (
                    <ConfirmAction
                      title={`Archive ${r.name}?`}
                      description="This removes the listing from search and stops new bookings. You can restore it as a draft with its history intact."
                      action="archive"
                      disabled={updating !== null}
                      onConfirm={() => void changeArchiveState(r)}
                    >
                      <Archive />
                      Archive
                    </ConfirmAction>
                  )}
                  <ConfirmAction
                    title={`Delete ${r.name}?`}
                    description="This permanently removes the listing, its images and saves. Resources with bookings, waiting lists or safety records must be archived instead."
                    action="delete" destructive className="sm:ml-auto"
                    disabled={updating !== null}
                    onConfirm={() => void remove(r.id)}
                  >
                    <Trash2 aria-hidden /> Delete
                  </ConfirmAction>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Layers}
          title="No resources yet"
          description="Add your first resource to make it discoverable and bookable."
          action={
            <Link href="/owner/resources/new" className={buttonVariants()}>
              Add resource
            </Link>
          }
        />
      )}
    </div>
  )
}
