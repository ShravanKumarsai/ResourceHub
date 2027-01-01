'use server'

import type { Database } from '@/lib/supabase/database.types'
import type { BookingTerms } from '@/lib/resources/campus'
import { verifyEvidence } from '@/lib/uploads/server'
import { revalidatePath } from 'next/cache'
import { parseUtcDate, sessionPhase } from './schedule'
import { requireWorkspaceRole } from '@/lib/auth/workspace'

const INVALID_TIME_MESSAGE = 'Choose a valid future time range before submitting.'
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function toRpcErrorMessage(error: { message?: string; code?: string }) {
  const message = error?.message ?? ''
  if (message === 'Unit blocked for calibration or turnaround.') return 'Calibration or turnaround blocks this unit. Choose a later time or a different unit.'
  if (message === 'Maintenance is scheduled for this time.') return 'This resource is under maintenance for the selected time. Check the schedule for updates.'
  if (message === 'Safety clearance required.') return 'Safety clearance required. Contact the equipment manager before booking.'
  if (message === 'This time is held for a waiting-list offer.') return 'Another borrower has a temporary hold. Check again shortly or choose another slot.'
  if (message === 'Outside booking hours.') return 'The schedule has changed. Refresh to see the new opening hours.'
  if (message === 'This booking cannot be rescheduled.') return 'This booking can no longer be moved. Check My bookings.'
  if (message === 'Choose a different time.') return 'Choose a different date or time to reschedule.'
  if (error.code === 'PGRST202') return 'Availability and waiting-list support is not enabled in the database yet.'
  if (message.toLowerCase().includes('authentication required')) return 'You need to be signed in to complete this action.'
  if (message.toLowerCase().includes('booking details are invalid')) return 'Booking details are invalid. Check the date, time range and purpose.'
  if (message.toLowerCase().includes('resource is unavailable')) return 'This resource is not accepting bookings right now.'
  if (message.toLowerCase().includes('rate limit')) return 'Too many booking requests. Please wait a minute and try again.'
  if (message.toLowerCase().includes('active reservation limit')) return "You have reached your institution's active reservation limit."
  if (message.toLowerCase().includes('overlapping resource limit')) return 'You have reached the maximum number of resources you can reserve at the same time.'
  if (message.toLowerCase().includes('already have an overlapping booking')) return 'You already have an overlapping booking request for this resource.'
  if (message.toLowerCase().includes('booking start time has passed')) return 'The booking start time has passed, so it can no longer be approved.'
  if (message.includes('Institutional access does not cover') || message.toLowerCase().includes('active student membership required')) return 'Check My applications. You need access to this equipment for the entire booking.'
  if (message.toLowerCase().includes('pending bookings can be reviewed')) return 'This request can no longer be reviewed.'
  if (message.toLowerCase().includes('active resource owner authorization required')) return 'You are not authorised to manage this resource.'
  if (message.toLowerCase().includes('booking participant authorization required')) return 'You are not a valid participant for this booking.'
  if (message.toLowerCase().includes('this booking cannot be cancelled')) return 'This booking cannot be cancelled from its current state.'
  if (message.toLowerCase().includes('condition report is invalid')) return 'The handover report could not be saved. Review the checklist and notes.'
  if (message.toLowerCase().includes('already joined this waiting list')) return 'You are already on the waiting list for this time slot.'
  if (message.toLowerCase().includes('requested time is not blocked by a confirmed booking')) return 'This time is no longer blocked by a confirmed booking, so a waiting-list entry is not needed.'
  if (message.toLowerCase().includes('waiting-list entry not found')) return 'This waiting-list entry could not be found.'
  if (message.toLowerCase().includes('only active waiting-list entries can be cancelled')) return 'This waiting-list entry is no longer active.'
  if (error.code === '23P01') return 'This time is already reserved. Choose a different slot.'
  if (message.toLowerCase().includes('duration exceeds')) return 'The requested duration exceeds the session limit.'
  if (message.toLowerCase().includes('already')) return 'A matching booking already exists for this request.'
  if (message.toLowerCase().includes('overlap') || message.toLowerCase().includes('conflict')) return 'This time overlaps with an existing approved booking.'
  if (message.toLowerCase().includes('not found')) return 'This booking could not be found.'
  return 'The booking action could not be completed. Please try again.'
}

export async function submitBookingRequest(input: {
  resourceId: string
  startsAt: string
  endsAt: string
  purpose: string
  idempotencyKey: string
  replaces?: string
  extraWeeks?: string[]
  projectId?: string
  overBudget?: boolean
  expected: BookingTerms[]
}) {
  const { supabase, user } = await requireWorkspaceRole('student')

  if (!input || typeof input.resourceId !== 'string' || !UUID_PATTERN.test(input.resourceId)) {
    throw new Error('The selected resource is invalid.')
  }
  if (typeof input.idempotencyKey !== 'string' || !UUID_PATTERN.test(input.idempotencyKey)) {
    throw new Error('This booking request could not be verified. Please try again.')
  }

  const startsAt = parseUtcDate(input.startsAt)
  const endsAt = parseUtcDate(input.endsAt)
  const purpose = typeof input.purpose === 'string' ? input.purpose.trim() : ''

  if (!purpose || purpose.length < 15 || purpose.length > 5000) {
    throw new Error('Describe the purpose of your booking in at least 15 characters.')
  }

  if (!startsAt || !endsAt || endsAt <= startsAt) return { error: INVALID_TIME_MESSAGE }
  if (input.replaces !== undefined && (typeof input.replaces !== 'string' || !UUID_PATTERN.test(input.replaces))) {
    return { error: 'The original booking is invalid.' }
  }

  const extra = input.extraWeeks ?? []
  if (!Array.isArray(extra) || extra.length > 2 || (input.replaces && extra.length) ||
      extra.some(key => typeof key !== 'string' || !UUID_PATTERN.test(key))) {
    return { error: 'Select one to three sessions.' }
  }
  if (!Array.isArray(input.expected) || input.expected.length !== extra.length + 1) {
    return { error: 'Review the rate for each session before booking.' }
  }
  const { data, error } = await supabase.rpc('booking_pilot', {
    p_action: 'book',
    p_data: {
      resource: input.resourceId, starts: input.startsAt, ends: input.endsAt,
      purpose, replaces: input.replaces ?? null, keys: [input.idempotencyKey, ...extra],
      expected: input.expected, project_id: input.projectId, over_budget: input.overBudget === true ? 'yes' : 'no',
    },
  })
  if (error) {
    if (error.message.includes('budget warning')) return { error: 'Project funds changed. Reopen the project selector and review your budget.' }
    if (error.message === 'Booking quote changed.') {
      const updated = JSON.parse(error.details || 'null') as BookingTerms[] | null
      if (updated?.length === input.expected.length) {
        return { error: 'Your rate or access changed. Review the new terms before submitting.', updated }
      }
      return { error: 'Your access changed. Refresh this page to check your approved dates.' }
    }
    const reason = error.message === 'Clock change in series.' ? 'A clock change affects the selected time.' : toRpcErrorMessage(error)
    return { error: extra.length ? 'Could not reserve the weekly series. ' + reason : reason }
  }

  if (typeof data !== 'string' || !data) return { error: 'No reference returned. Check My bookings before trying again.' }
  revalidatePath('/student/handover')
  revalidatePath('/student/bookings')
  revalidatePath('/student/dashboard')
  revalidatePath('/student/explore')
  revalidatePath('/owner/requests')
  revalidatePath('/owner/dashboard')
  // The manager may have changed approval mode since the detail page loaded.
  const { data: booking } = await supabase
    .from('bookings')
    .select('status')
    .eq('id', data)
    .eq('requester_user_id', user.id)
    .maybeSingle()
  return { bookingId: data, status: booking?.status ?? null }
}

export async function getBookingAvailability(input: {
  resourceId: string
  startsAt: string
  endsAt: string
}) {
  if (
    !input ||
    typeof input !== 'object' ||
    typeof input.resourceId !== 'string' ||
    !UUID_PATTERN.test(input.resourceId) ||
    typeof input.startsAt !== 'string' ||
    typeof input.endsAt !== 'string'
  ) {
    throw new Error('The availability request is invalid.')
  }

  const startsAt = parseUtcDate(input.startsAt)
  const endsAt = parseUtcDate(input.endsAt)
  if (!startsAt || !endsAt || endsAt <= startsAt || startsAt <= new Date()) {
    return { error: INVALID_TIME_MESSAGE }
  }

  const { supabase } = await requireWorkspaceRole('student')
  const intent = await supabase.rpc('booking_intent', {
    p_action: 'check',
    p_data: { resource: input.resourceId, starts: startsAt.toISOString(), ends: endsAt.toISOString() },
  })
  type Availability = Database['public']['Functions']['get_resource_booking_availability']['Returns'][number]
  let result = intent.data as (Availability & {
    now?: string
    can_hold?: boolean
    blocked_until?: string | null
    median_wait?: number | null
    mine?: { resource: string; starts: string; ends: string; issued: string; expires: string } | null
  }) | null
  // Keep existing campuses usable until the intent RPC reaches the API schema cache.
  if (intent.error?.code === 'PGRST202') {
    const legacy = await supabase.rpc('get_resource_booking_availability', {
      p_resource_id: input.resourceId,
      p_starts_at: startsAt.toISOString(),
      p_ends_at: endsAt.toISOString(),
    })
    if (legacy.error) return { error: toRpcErrorMessage(legacy.error) }
    result = legacy.data?.[0] ?? null
  } else if (intent.error) {
    return { error: toRpcErrorMessage(intent.error) }
  }

  if (!result) {
    return { error: 'Availability could not be confirmed by the database.' }
  }

  return {
    resourceAvailable: result.resource_available,
    hardConflict: result.has_confirmed_conflict,
    softConflict: result.has_pending_conflict,
    alreadyOnWaitingList: result.already_on_waiting_list,
    canJoinWaitingList: result.can_join_waiting_list,
    medianWait: result.median_wait,
    hold: result.now ? {
      checkedAt: result.now, allowed: result.can_hold, mine: result.mine, blockedUntil: result.blocked_until,
    } : undefined,
  }
}

export async function reviewBookingRequest(input: {
  bookingId: string
  decision: 'approved' | 'rejected'
  note?: string
}) {
  const { supabase, user } = await requireWorkspaceRole('resource_manager')

  if (
    !input || typeof input.bookingId !== 'string' || !UUID_PATTERN.test(input.bookingId) ||
    !['approved', 'rejected'].includes(input.decision) ||
    (input.decision === 'rejected' && (typeof input.note !== 'string' || input.note.trim().replace(/\s+/g, ' ').length < 5)) ||
    (input.note !== undefined && (typeof input.note !== 'string' || input.note.length > 2000))
  ) {
    throw new Error('This booking request is invalid.')
  }

  const { data: booking, error: bookingError } = await supabase
    .from('bookings')
    .select('id, status, resource_id, requester_user_id, institution_id')
    .eq('id', input.bookingId)
    .maybeSingle()

  if (bookingError) throw bookingError
  if (!booking) {
    throw new Error('This booking request could not be found.')
  }

  const { data: resource, error: resourceError } = await supabase
    .from('resources')
    .select('id, owner_user_id, institution_id')
    .eq('id', booking.resource_id)
    .maybeSingle()

  if (resourceError) throw resourceError
  if (!resource || resource.owner_user_id !== user.id) {
    throw new Error('You do not manage this resource.')
  }

  if (booking.status !== 'pending') {
    throw new Error('Only pending requests can be reviewed.')
  }

  if (booking.requester_user_id === user.id) {
    throw new Error('Students cannot approve or reject their own requests.')
  }

  const { error } = await supabase.rpc('review_resource_booking', {
    p_booking_id: input.bookingId,
    p_decision: input.decision,
    p_note: input.note?.trim() || null,
  })

  if (error) {
    return { error: toRpcErrorMessage(error) }
  }

  revalidatePath('/owner/requests')
  revalidatePath('/owner/dashboard')
  revalidatePath('/student/bookings')
  return { ok: true }
}

export async function cancelBookingRequest(bookingId: string, withdraw = false) {
  const { supabase, user } = await requireWorkspaceRole('student')

  if (typeof bookingId !== 'string' || !UUID_PATTERN.test(bookingId)) {
    throw new Error('This booking is invalid.')
  }

  const { data: booking, error: bookingError } = await supabase
    .from('bookings')
    .select('id, requester_user_id, status, starts_at, disrupted_at, replaces_booking_id')
    .eq('id', bookingId)
    .maybeSingle()

  if (bookingError) throw bookingError
  if (!booking || booking.requester_user_id !== user.id) {
    throw new Error('You can only cancel your own bookings.')
  }

  if (!['pending', 'approved'].includes(booking.status) ||
    (Date.parse(booking.starts_at) <= Date.now() && !booking.disrupted_at &&
      !(booking.status === 'pending' && booking.replaces_booking_id))) {
    return { error: 'Only upcoming requests and approved bookings can be cancelled.' }
  }

  const { error } = await supabase.rpc(withdraw ? 'withdraw_booking_move' : 'cancel_resource_booking', { p_booking_id: bookingId })
  if (error) {
    return { error: toRpcErrorMessage(error) }
  }

  revalidatePath('/student/handover')
  revalidatePath('/student/bookings')
  revalidatePath('/student/dashboard')
  return { ok: true }
}

export async function recordBookingCondition(input: {
  bookingId: string
  phase: 'check_out' | 'check_in'
  rating: 'excellent' | 'good' | 'minor_wear' | 'damaged'
  notes: string
  checklist: string[]
  evidencePaths?: string[]
}): Promise<{ ok: true } | { error: string }> {
  if (!input || typeof input !== 'object') {
    return { error: 'The handover report is invalid.' }
  }
  const { supabase, user, institutionIds } = await requireWorkspaceRole('student')

  if (typeof input.bookingId !== 'string' || !UUID_PATTERN.test(input.bookingId)) {
    return { error: 'This booking is invalid.' }
  }
  if (
    !['check_out', 'check_in'].includes(input.phase) ||
    !['excellent', 'good', 'minor_wear', 'damaged'].includes(input.rating) ||
    typeof input.notes !== 'string' ||
    input.notes.length > 2000 ||
    (input.rating === 'damaged' && input.notes.trim().length < 10) ||
    (input.evidencePaths !== undefined &&
      (!Array.isArray(input.evidencePaths) ||
        input.evidencePaths.length > 8 ||
        input.evidencePaths.some((path) => typeof path !== 'string' || path.length > 300))) ||
    !Array.isArray(input.checklist) ||
    input.checklist.length === 0 ||
    input.checklist.length > 100 ||
    input.checklist.some((item) => typeof item !== 'string' || item.trim().length === 0 || item.length > 500)
  ) {
    return { error: 'The handover report is invalid. Review the condition and checklist.' }
  }

  const { data: booking, error: bookingError } = await supabase
    .from('bookings')
    .select('id, requester_user_id, status, institution_id, starts_at, ends_at')
    .eq('id', input.bookingId)
    .maybeSingle()

  if (bookingError) return { error: 'Could not verify your booking. Please try again.' }
  if (!booking || booking.requester_user_id !== user.id || !institutionIds.includes(booking.institution_id)) {
    return { error: 'Only the student with an active membership who booked this resource can record its handover.' }
  }
  const evidencePrefix = `${booking.institution_id}/${booking.id}/${input.phase}/${user.id}/`
  if (input.evidencePaths?.some((path) =>
    !path.startsWith(evidencePrefix) ||
    !/^[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/.test(path.slice(evidencePrefix.length))
  )) {
    return { error: 'The handover evidence does not belong to this booking.' }
  }

  if (input.phase === 'check_out' && (booking.status !== 'approved' || sessionPhase(booking.starts_at, booking.ends_at, Date.now()) !== 'due')) {
    return { error: 'Check-out is only available during your approved session.' }
  }
  if (input.phase === 'check_in' && booking.status !== 'in_use') {
    return { error: 'This resource is no longer checked out. Refresh to see its current status.' }
  }

  try {
    await verifyEvidence(supabase, 'handover-evidence', input.evidencePaths ?? [])
  } catch (cause) {
    return { error: cause instanceof Error ? cause.message : 'Unable to verify the handover evidence.' }
  }
  const { data: reportId, error } = await supabase.rpc('record_booking_condition_report', {
    p_booking_id: input.bookingId,
    p_phase: input.phase,
    p_rating: input.rating,
    p_notes: input.notes.trim() || '',
    p_checklist: input.checklist,
    p_evidence_paths: input.evidencePaths ?? [],
  })

  if (error) {
    if (error.message === 'Manager release required.') {
      return { error: 'Release expired or unavailable. Check your reference with the resource manager.' }
    }
    if (error.message === 'Previous handover still open.') {
      return { error: 'The previous loan or return inspection is still open. Ask the manager to clear it before collecting this item.' }
    }
    if (error.code === '55000' || error.code === '23505') {
      return { error: 'The booking has changed. Close this form and refresh to see its current status.' }
    }
    if (error.message === 'Maintenance is scheduled for this time.') {
      return { error: 'Checkout paused for maintenance. Check My bookings for updates.' }
    }
    if (error.message === 'Safety clearance required.') {
      return { error: 'Ask your resource manager to confirm safety clearance before checkout.' }
    }
    if (error.message === 'Condition evidence is invalid or unavailable.') {
      return { error: 'The attachments could not be verified. Select the files again and retry.' }
    }
    if (error.code === '42501') return { error: 'You no longer have access to this handover. Contact your institution.' }
    return { error: 'Could not save the condition report. Check the booking and try again.' }
  }
  if (!reportId) {
    return { error: 'Save could not be confirmed. Refresh before trying again.' }
  }

  revalidatePath('/student/bookings')
  revalidatePath('/student/dashboard')
  revalidatePath('/owner/dashboard')
  revalidatePath('/student/handover')
  revalidatePath('/owner/handover')
  revalidatePath('/owner/requests')
  revalidatePath('/owner/notifications')
  revalidatePath('/student/notifications')
  return { ok: true }
}

export async function joinWaitingListRequest(input: {
  resourceId: string
  startsAt: string
  endsAt: string
}) {
  const { supabase, user } = await requireWorkspaceRole('student')

  if (
    !input ||
    typeof input !== 'object' ||
    typeof input.resourceId !== 'string' ||
    !UUID_PATTERN.test(input.resourceId) ||
    typeof input.startsAt !== 'string' ||
    typeof input.endsAt !== 'string'
  ) {
    throw new Error('The selected resource is invalid.')
  }

  const startsAt = parseUtcDate(input.startsAt)
  const endsAt = parseUtcDate(input.endsAt)
  if (!startsAt || !endsAt || endsAt <= startsAt || startsAt <= new Date()) {
    return { error: INVALID_TIME_MESSAGE }
  }

  const { data: resource, error: resourceError } = await supabase
    .from('resources')
    .select('id, listed, institution_id')
    .eq('id', input.resourceId)
    .eq('listed', true)
    .maybeSingle()

  if (resourceError) throw resourceError
  if (!resource) {
    throw new Error('This resource is not available for a waiting list entry.')
  }

  const { data, error } = await supabase.rpc('join_resource_waiting_list', {
    p_resource_id: input.resourceId,
    p_starts_at: input.startsAt,
    p_ends_at: input.endsAt,
  })

  if (error) {
    if (error.code === '23505' || error.message.toLowerCase().includes('already joined this waiting list')) {
      return { error: 'You are already on the waiting list for this time slot.' }
    }
    return { error: toRpcErrorMessage(error) }
  }

  revalidatePath('/student/bookings')
  revalidatePath('/student/explore')
  if (!data) throw new Error('The waiting-list request did not return an entry reference.')
  return { entryId: data, userId: user.id }
}

export async function cancelWaitingListRequest(entryId: string) {
  const { supabase } = await requireWorkspaceRole('student')

  if (typeof entryId !== 'string' || !UUID_PATTERN.test(entryId)) {
    throw new Error('This waiting-list entry is invalid.')
  }

  const { error } = await supabase.rpc('cancel_resource_waiting_list', {
    p_entry_id: entryId,
  })

  if (error) {
    return { error: toRpcErrorMessage(error) }
  }

  revalidatePath('/student/bookings')
  revalidatePath('/student/activity')
  return { ok: true }
}

export async function approveSimpleRequests(items:{id:string;version:string}[]) {
  const {supabase} = await requireWorkspaceRole('resource_manager')
  if (!Array.isArray(items) || items.length<2 || items.length>5 ||
    items.some(item=>!item || !UUID_PATTERN.test(item.id) || !Number.isFinite(Date.parse(item.version)))) return false
  const {data,error} = await supabase.rpc('campus_access',{p_action:'approve_group',p_data:{items}})
  if (error || data!==items.length) return false
  for (const path of ['/owner/requests','/owner/dashboard','/student/bookings']) revalidatePath(path)
  return true
}
