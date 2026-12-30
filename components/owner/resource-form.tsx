'use client'

import { hasCampusName } from '@/lib/auth/campus'
import { validateUpload } from '@/lib/uploads/validate'
import { RouteLink as Link } from '@/components/ui/route-link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ImagePlus, UploadCloud, X } from 'lucide-react'
import { toast } from 'sonner'
import { removeResourceImage, saveResource, setResourceImagePath } from '@/app/owner/resources/actions'
import { ConfirmAction } from '@/components/app/confirm-action'
import { ProgressButton } from '@/components/app/action-progress'
import { PageHeader, SectionCard } from '@/components/page-header'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { AVAILABILITY_LABEL } from '@/lib/format'
import { createClient } from '@/lib/supabase/client'
import { CATEGORIES, type Availability, type Category, type Resource, type ResourceOwnerMembership } from '@/lib/types'

const lines = (value: string) =>
  value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

const normalizeCategoryValue = (value: string) => value.replace(/\s+/g, ' ').trim()

function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string
  label: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      {children}
      {hint ? <p className="text-ink-muted mt-1.5 text-xs">{hint}</p> : null}
    </div>
  )
}

export function ResourceForm({
  resource,
  ownerMemberships,
  resourceCategories,
}: {
  resource?: Resource | null
  ownerMemberships?: ResourceOwnerMembership[]
  resourceCategories?: string[]
}) {
  const router = useRouter()
  const memberships = ownerMemberships ?? []
  const [membershipId, setMembershipId] = useState(resource?.ownerMembershipId ?? memberships[0]?.id ?? '')
  const [name, setName] = useState(resource?.name ?? '')
  const [category, setCategory] = useState<Category>(resource?.category ?? resourceCategories?.[0] ?? CATEGORIES[0])
  const [location, setLocation] = useState(resource?.location ?? '')
  const [description, setDescription] = useState(resource?.description ?? '')
  const [availability, setAvailability] = useState<Availability>(resource?.availability ?? 'available')
  const [rate, setRate] = useState(String(resource?.hourlyRate ?? 0))
  const [maxHours, setMaxHours] = useState(String(resource?.maxDurationHours ?? 4))
  const [approval, setApproval] = useState<Resource['approval']>(resource?.approval ?? 'Owner approval')
  const [specs, setSpecs] = useState(resource?.specs.map((spec) => `${spec.label}: ${spec.value}`).join('\n') ?? '')
  const [highlights, setHighlights] = useState(resource?.highlights.join('\n') ?? '')
  const [eligibility, setEligibility] = useState(resource?.eligibility.join('\n') ?? '')
  const [training, setTraining] = useState(resource?.training.join('\n') ?? '')
  const [safety, setSafety] = useState(resource?.safety.join('\n') ?? '')
  const [useCases, setUseCases] = useState(resource?.useCases.join('\n') ?? '')
  const [instructions, setInstructions] = useState(resource?.instructions.join('\n') ?? '')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState('')
  const [uploading, setUploading] = useState(false)
  const [validatingImage, setValidatingImage] = useState(false)
  const [savedId, setSavedId] = useState(resource?.id)
  const [uploadFailed, setUploadFailed] = useState(false)
  const busy = uploading || validatingImage

  useEffect(() => {
    if (!selectedFile) {
      setImagePreview(resource?.image ?? '')
      return
    }
    const url = URL.createObjectURL(selectedFile)
    setImagePreview(url)
    return () => URL.revokeObjectURL(url)
  }, [selectedFile, resource?.image])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [fileError, setFileError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const categoryOptions = useMemo(() => {
    const normalizedOptions = new Map<string, string>()
    for (const option of [...(resourceCategories ?? []), ...CATEGORIES, category]) {
      const normalized = normalizeCategoryValue(option)
      if (!normalized) continue
      const key = normalized.toLowerCase()
      if (!normalizedOptions.has(key)) normalizedOptions.set(key, normalized)
    }
    return [...normalizedOptions.values()].sort((a, b) => a.localeCompare(b))
  }, [category, resourceCategories])

  const validateImage = async (file: File | null) => {
    if (!file) {
      setSelectedFile(null)
      setFileError(null)
      return
    }

    setValidatingImage(true)
    try {
      await validateUpload(file, 'resource')
    } catch (error) {
      setSelectedFile(null)
      setFileError(error instanceof Error ? error.message : 'The selected image cannot be read.')
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    } finally {
      setValidatingImage(false)
    }

    setSelectedFile(file)
    setFileError(null)
  }

  const campusReady = hasCampusName(memberships.find(m => m.id === membershipId)?.institutionName)
  const supervised = /hydraulic[\s-]+(machine|press)/i.test(name + ' ' + description)
  const kit = lines(specs).filter(line => /^kit\s*:/i.test(line)).map(line => line.slice(line.indexOf(':') + 1).trim())
  const room = /room|hall|auditorium|venue/i.test(category + ' ' + name)
  const capacity = lines(specs).some(line => /^capacity\s*:\s*[1-9]\d{0,4}\s*(?:seats|people)?$/i.test(line))
  const publishingIssues = [
    !campusReady && !resource?.listed && 'Ask a campus administrator to confirm the official name.',
    supervised && (!training.trim() || !safety.trim()) && 'Include the training and safety requirements.',
    (kit.some(item => !item || item.length > 80) || kit.length > 20 || new Set(kit).size !== kit.length) && 'Use up to 20 distinct kit items with 1–80 characters each.',
    room && !capacity && !resource?.listed && 'Add a Capacity specification with the number of seats.',
  ].filter(Boolean)

  async function submit(listed: boolean) {
    if (listed && publishingIssues.length) {
      toast.error('Finish the publication checklist or save a draft.')
      return
    }
    if (busy) return
    const next: Record<string, string> = {}
    const normalizedCategory = normalizeCategoryValue(category)
    if (!membershipId) next.membership = 'Choose an active resource-owner membership.'
    if (!name.trim()) next.name = 'Enter a resource name.'
    if (!normalizedCategory) next.category = 'Choose or create a category.'
    if (!location.trim()) next.location = 'Enter the building and room.'
    if (description.trim().length < 20) next.description = 'Add a description of at least 20 characters.'
    const hourlyRate = Number(rate)
    const maximumHours = Number(maxHours)
    if (!rate.trim() || !Number.isFinite(hourlyRate) || hourlyRate < 0 || hourlyRate > 99999999.99 ||
        Number(hourlyRate.toFixed(2)) !== hourlyRate) next.rate = 'Enter ₹0 to ₹9,99,99,999.99 with up to two decimal places.'
    if (!Number.isSafeInteger(maximumHours) || maximumHours < 1 || maximumHours > 168) next.maxHours = 'Enter a whole number of hours from 1 to 168.'
    setErrors(next)
    if (Object.keys(next).length) {
      toast.error('Check the required fields before saving.', {
        description: 'Some details still need attention.',
      })
      return
    }

    setUploading(true)
    setUploadFailed(false)
    let detailsSaved = false
    try {
      const saved = await saveResource({
        id: savedId,
        ownerMembershipId: membershipId,
        name: name.trim(),
        category: normalizedCategory as Category,
        location: location.trim(),
        description: description.trim(),
        availability,
        hourlyRate,
        maxDurationHours: Number(maxHours),
        approval,
        specs: lines(specs).map((line) => {
          const [label, ...rest] = line.split(':')
          return rest.length ? { label: label.trim(), value: rest.join(':').trim() } : { label: 'Detail', value: line }
        }),
        highlights: lines(highlights),
        eligibility: lines(eligibility),
        training: lines(training),
        safety: lines(safety),
        useCases: lines(useCases),
        instructions: lines(instructions),
        listed,
        hasNewImage: !!selectedFile,
      })

      // A storage failure leaves the saved resource in place. Retry against its ID.
      setSavedId(saved.id)
      detailsSaved = true
      if (selectedFile) {
        const supabase = createClient()
        const extension = selectedFile.type === 'image/jpeg' ? 'jpg' : selectedFile.type === 'image/png' ? 'png' : 'webp'
        const safeName = `${crypto.randomUUID()}.${extension}`
        const uploadPath = `${saved.id}/${safeName}`
        const { error: uploadError } = await supabase.storage.from('resource-images').upload(uploadPath, selectedFile, {
          cacheControl: '3600',
          upsert: false,
          contentType: selectedFile.type || 'image/png',
        })

        if (uploadError) throw new Error('Image upload failed. Please try again.')
        try {
          await setResourceImagePath(saved.id, uploadPath, listed)
        } catch (error) {
          await supabase.storage.from('resource-images').remove([uploadPath])
          throw error
        }
        if (saved.previousImagePath && saved.previousImagePath !== uploadPath) {
          const { error: removeError } = await supabase.storage.from('resource-images').remove([saved.previousImagePath])
          if (removeError) toast.warning('The image was saved, but the previous file could not be removed.')
        }
      }

      toast.success(listed ? 'Resource saved' : 'Draft saved', {
        description: selectedFile ? 'The resource and image are now connected.' : 'The resource record was saved successfully.',
      })
      router.push('/owner/resources')
    } catch (error) {
      setUploadFailed(detailsSaved)
      const message = detailsSaved ? 'Details saved. Retry saving the image.' : 'The resource could not be saved. Check your details and try again.'
      toast.error(message)
    } finally {
      setUploading(false)
    }
  }

  async function handleRemoveImage() {
    if (resource?.imagePath && !selectedFile) {
      setUploading(true)
      try {
        await removeResourceImage(resource.id)
        setImagePreview('')
        toast.success('Image removed from this resource.')
        router.refresh()
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'The image could not be removed.')
      } finally {
        setUploading(false)
      }
      return
    }

    setSelectedFile(null)
    setFileError(null)
    setUploadFailed(false)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const err = (key: string) =>
    errors[key] ? (
      <p role="alert" className="text-status-rejected mt-1.5 text-xs">
        {errors[key]}
      </p>
    ) : null

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void submit(!resource?.archivedAt)
      }}
      className="min-w-0 space-y-6 wrap-anywhere"
      noValidate
    >
      <PageHeader
        title={resource ? 'Edit resource' : 'Add a resource'}
        description="Set the listing details, booking rules and safety requirements students will see."
      />

      <SectionCard title="Basic information" description="Set the core details that will define the resource for students and owners.">
        <div className="grid gap-5 md:grid-cols-2">
          {memberships.length > 1 ? (
            <div className="md:col-span-2">
              <Field id="rf-membership" label="Institution membership">
                <NativeSelect id="rf-membership" disabled={!!savedId} value={membershipId} onChange={(e) => setMembershipId(e.target.value)}>
                  {memberships.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.institutionName}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            </div>
          ) : null}

          <Field id="rf-name" label="Resource name">
            <Input id="rf-name" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name} />
            {err('name')}
          </Field>

          <Field id="rf-category" label="Category" hint="Choose an existing category or type a new one.">
            <Input
              id="rf-category"
              list="resource-categories"
              maxLength={120}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-invalid={!!errors.category}
            />
            <datalist id="resource-categories">
              {categoryOptions.map((option) => (
                <option key={option} value={option} />
              ))}
            </datalist>
            {err('category')}
          </Field>

          <Field id="rf-location" label="Location" hint="Building, suite and room details.">
            <Input id="rf-location" maxLength={240} value={location} onChange={(e) => setLocation(e.target.value)} aria-invalid={!!errors.location} />
            {err('location')}
          </Field>

          <Field id="rf-availability" label="Availability">
            {resource?.underRepair && <p className="mb-2 text-sm text-status-maintenance">Under maintenance. This setting applies after repairs are complete.</p>}
            <NativeSelect id="rf-availability" value={availability} onChange={(e) => setAvailability(e.target.value as Availability)}>
              {(Object.keys(AVAILABILITY_LABEL) as Availability[]).map((option) => (
                <option key={option} value={option}>
                  {AVAILABILITY_LABEL[option]}
                </option>
              ))}
            </NativeSelect>
          </Field>

          <div className="md:col-span-2">
            <Field id="rf-description" label="Description">
              <Textarea
                id="rf-description"
                maxLength={10000}
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                aria-invalid={!!errors.description}
              />
              {err('description')}
            </Field>
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Resource image" description="Upload a PNG, JPEG or WebP image up to 5 MB.">
        <div className="grid gap-5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
          <div className="rounded-xl border border-dashed border-line bg-surface p-4">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(event) => void validateImage(event.target.files?.[0] ?? null)}
              disabled={busy}
              className="peer sr-only"
              id="resource-image-upload"
            />
            <label htmlFor="resource-image-upload" className="peer-focus-visible:ring-2 peer-focus-visible:ring-teal group flex cursor-pointer transition-colors hover:border-link flex-col items-center justify-center gap-3 rounded-lg border border-line bg-white px-4 py-8 text-center">
              <span className="flex size-12 items-center justify-center rounded-full bg-teal-soft text-teal motion-safe:transition-transform motion-safe:group-hover:-translate-y-1">
                <ImagePlus className="size-5" />
              </span>
              <span className="text-sm font-medium">Upload an image from your device</span>
              <span className="text-ink-muted text-xs">PNG, JPEG or WebP · up to 5 MB</span>
            </label>
            {fileError ? <p role="alert" className="text-status-rejected mt-3 text-xs">{fileError}</p> : null}
            {(selectedFile || resource?.imagePath) ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-white px-3 py-2 text-sm">
                <span className="truncate">{selectedFile ? selectedFile.name : 'Current image'}</span>
                {selectedFile ? (
                  <Button type="button" variant="ghost" size="sm" onClick={() => void handleRemoveImage()} disabled={busy}>
                    <X /> Remove
                  </Button>
                ) : (
                  <ConfirmAction
                    title="Remove this image?"
                    description="This immediately deletes the saved image from the resource."
                    action="remove"
                    disabled={busy}
                    onConfirm={() => void handleRemoveImage()}
                  >
                    <X /> Remove
                  </ConfirmAction>
                )}
              </div>
            ) : null}
          </div>

          <div className="flex min-h-44 items-center justify-center overflow-hidden rounded-xl border border-line bg-white p-3">
            {imagePreview ? (
              <img src={imagePreview} alt={name || 'Resource preview'} className="h-full max-h-52 w-full rounded-lg object-cover motion-safe:animate-in motion-safe:fade-in duration-200" />
            ) : (
              <div className="flex flex-col items-center gap-2 text-ink-muted">
                <UploadCloud className="size-8" />
                <span className="text-xs">No image selected</span>
              </div>
            )}
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Booking rules">
        <div className="grid gap-5 md:grid-cols-3">
          <Field id="rf-rate" label="Hourly rate (₹ INR)" hint="Enter 0 for no charge.">
            <Input id="rf-rate" type="number" min={0} max="99999999.99" step="0.01" value={rate} onChange={(e) => setRate(e.target.value)} />
            {err('rate')}
          </Field>
          <Field id="rf-max" label="Maximum session (hours)">
            <Input id="rf-max" type="number" min={1} max={168} step="1" value={maxHours} onChange={(e) => setMaxHours(e.target.value)} />
            {err('maxHours')}
          </Field>
          <Field id="rf-approval" label="Approval">
            <NativeSelect id="rf-approval" value={approval} onChange={(e) => setApproval(e.target.value as Resource['approval'])}>
              <option>Owner approval</option>
              <option>Automatic confirmation</option>
            </NativeSelect>
          </Field>
        </div>
      </SectionCard>

      <SectionCard title="Details" description="Enter one item per line.">
        <div className="grid gap-5 md:grid-cols-2">
          <Field id="rf-specs" label="Specifications" hint="Use one label and value per line, such as Capacity: 60 or Kit: Charging cable. Each Kit entry is checked at collection and return.">
            <Textarea id="rf-specs" rows={5} value={specs} onChange={(e) => setSpecs(e.target.value)} />
          </Field>
          <Field id="rf-highlights" label="Highlights">
            <Textarea id="rf-highlights" rows={5} value={highlights} onChange={(e) => setHighlights(e.target.value)} />
          </Field>
          <Field id="rf-eligibility" label="Eligibility">
            <Textarea id="rf-eligibility" rows={4} value={eligibility} onChange={(e) => setEligibility(e.target.value)} />
          </Field>
          <Field id="rf-training" label="Required training">
            <Textarea id="rf-training" rows={4} value={training} onChange={(e) => setTraining(e.target.value)} />
          </Field>
          <Field id="rf-safety" label="Safety requirements">
            <Textarea id="rf-safety" rows={4} value={safety} onChange={(e) => setSafety(e.target.value)} />
          </Field>
          <Field id="rf-usecases" label="Typical use cases and search synonyms">
            <Textarea placeholder="One per line, e.g. surface imaging or SEM" id="rf-usecases" rows={4} value={useCases} onChange={(e) => setUseCases(e.target.value)} />
          </Field>
          <div className="md:col-span-2">
            <Field id="rf-instructions" label="Usage instructions">
              <Textarea placeholder="Add a line beginning Sample prep: to show it in comparisons" id="rf-instructions" rows={4} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
            </Field>
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Student preview" description="Review the public details before publishing.">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1 rounded-lg bg-canvas p-4 text-sm wrap-anywhere">
            <p className="text-xs text-ink-muted">{category} · {location || 'Add location'}</p>
            <h3 className="text-lg font-semibold">{name || 'Resource name'}</h3>
            <p>{approval} · {Number(rate) > 0 ? '₹' + rate + '/hour' : 'Free'} · Up to {maxHours} h</p>
            <p>{room ? 'Exclusive room reservation' : 'One unit per listing'} · {kit.length} kit items</p>
            <p className="line-clamp-3">{description}</p>
          </div>
          <div className="space-y-2 text-sm">
            <h3 className="font-semibold">Publication checklist</h3>
            {publishingIssues.map(item => <p key={String(item)} className="text-status-pending">{item}</p>)}
            <p>Verify location, rate, maximum hours and approval mode. Review opening hours and the internal asset tag in the resource controls.</p>
          </div>
        </div>
      </SectionCard>
      {uploadFailed ? (
        <p role="alert" className="rounded-lg bg-status-pending-bg p-3 text-sm text-status-pending">
          Your details were saved. The image could not be attached. Try saving again or remove the selected image.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <Link href="/owner/resources" className={buttonVariants({ variant: 'ghost' })}>
          Cancel
        </Link>
        {!resource?.archivedAt ? (
          <Button type="button" variant="outline" onClick={() => void submit(false)} disabled={busy}>
            Save as draft
          </Button>
        ) : null}
        <ProgressButton type="submit" disabled={busy} pending={uploading} pendingLabel="Saving…">
          {resource?.archivedAt || resource?.listed ? 'Save changes' : 'Publish resource'}
        </ProgressButton>
      </div>
    </form>
  )
}
