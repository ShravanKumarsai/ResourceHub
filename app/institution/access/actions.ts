'use server'

import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { isUuid } from '@/lib/auth/access'
import { campusSetup } from '@/lib/resources/campus-setup'
import { indiaDate } from '@/lib/format'
import type { Json } from '@/lib/supabase/database.types'
import { accessContext, adminData } from './context'
import { readRoster, reviewStage, rosterEntry } from './model'

export async function manageAccess(form: FormData) {
  const context = await accessContext()
  if (!context) return { error: 'Verify an authenticator before making changes.' }
  const { institution, user, supabase } = context
  const field = (key: string) => String(form.get(key) ?? '').trim()
  if (field('institution_id') !== institution.id) return { error: 'Your campus changed. Reload this page.' }
  const institution_id = institution.id
  const id = field('id')
  const decision = field('decision')
  const action = field('action')
  const stale = { error: 'This request is unavailable or was already reviewed. Reload to see the latest status.' }
  let payload: Json
  let success: string
  let hasAcademicYear = false

  switch (action) {
    case 'review': {
      if (!isUuid(id)) return stale
      const app = (await adminData(context, 'requests', 1, id))?.applications.find(row => row.id === id)
      if (!app || app.user_id === user.id) return stale
      const stage = reviewStage(app, institution.id)
      if (!stage || (decision !== stage && (!['reject', 'correct'].includes(decision) || stage === 'revoke'))) return stale
      if (!form.has('confirmed')) return { error: 'Confirm your review before saving.' }
      const note = field('note')
      if (note.length > 500 || (['reject', 'revoke', 'correct'].includes(decision) && !note)) {
        return { error: 'Include a reason of up to 500 characters for a correction, rejection or revocation.' }
      }
      payload = { institution_id, id, decision, note }
      success = decision === 'correct' ? 'Sent back for corrections.' :
        decision === 'endorse' ? 'Endorsed and sent to the host institution.' :
        decision === 'revoke' ? 'Access revoked. Check the bookings requiring review.' :
        decision === 'approve' ? 'Access approved.' : 'Application rejected.'
      break
    }
    case 'remove': {
      if (!form.has('confirmed')) return { error: 'Confirm removing this student from the roster.' }
      payload = { institution_id, email: field('email'), student_id: field('student_id') }
      success = 'Roster entry removed. Review any active grants separately.'
      break
    }
    case 'roster': {
      try {
        const rows = form.has('csv') ? readRoster(field('csv'), indiaDate()) : [rosterEntry({
          academic_year: field('academic_year') ? Number(field('academic_year')) : undefined,
          email: field('email'), student_id: field('student_id'), department: field('department'), valid_until: field('valid_until'),
        }, indiaDate())]
        hasAcademicYear = rows.some(row => row.academic_year != null)
        payload = { institution_id, rows }
        success = rows.length === 1 ? 'Roster entry saved.' : rows.length + ' roster entries saved.'
      } catch (error) {
        return { error: error instanceof Error ? error.message : 'Check the roster and try again.' }
      }
      break
    }
    case 'profile': {
      const description = field('description')
      const city = field('city')
      const website = field('website')
      const departments = [...new Set(field('departments').split(/\r?\n/).map(d => d.trim()).filter(Boolean))]
      if (departments.length > 100 || departments.some(d => d.length > 120)) return { error: 'Use up to 100 departments of 120 characters each.' }
      if (description.length > 2000 || city.length > 120) return { error: 'Shorten the description or city.' }
      if (website && (website.length > 400 || !website.startsWith('https://') || !URL.canParse(website) ||
          new URL(website).username || new URL(website).password)) return { error: 'Use a public HTTPS website.' }
      payload = { institution_id, description, city, website, departments }
      success = 'Public profile updated.'
      break
    }
    case 'partner': {
      const to_id = field('to_id')
      if (!isUuid(to_id) || to_id === institution.id) return { error: 'Choose another institution.' }
      payload = { institution_id, to_id }
      success = 'Partnership request submitted.'
      break
    }
    case 'partnership': {
      if (!isUuid(id)) return stale
      const partner = (await adminData(context, 'partners', 1, id))?.partnerships.find(row => row.id === id)
      if (!partner || !form.has('confirmed')) return stale
      if (decision === 'revoke') {
        if (partner.status !== 'active') return stale
      } else if (!['approve', 'reject'].includes(decision) || partner.status !== 'pending' || partner.to_id !== institution.id) return stale
      payload = { id, decision }
      success = 'Partnership updated.'
      break
    }
    default: return { error: 'Choose a valid action.' }
  }

  const correction = action === 'review' && decision === 'correct'
  const { error } = hasAcademicYear
    ? { error: await campusSetup('roster', payload) ? null : { code: 'roster' } }
    : await supabase.rpc(correction || action === 'remove' ? 'case_workflow' : 'campus_access', {
    p_action: correction ? 'correct' : action, p_data: payload,
  })
  if (error?.code === 'roster') return { error: 'Check the verified domain, published departments, student IDs and enrollment dates.' }
  if (error?.code === '42501') return { error: 'Verify your administrator access and authenticator, then try again.' }
  if (error?.code === '23505') return { error: 'A matching record already exists. Check the details.' }
  if (error) return { error: 'Could not save changes. Check the details and current status before trying again.' }
  revalidatePath('/institution/access')
  if (action === 'roster' || action === 'remove' || action === 'profile') revalidatePath('/institution/onboarding')
  if (action === 'review') {
    revalidatePath('/institution/dashboard')
    revalidatePath('/institution')
    revalidatePath('/access')
  }
  if (['partner', 'partnership', 'profile'].includes(action)) revalidatePath('/universities', 'layout')
  return { success }
}

export async function selectCampus(form: FormData) {
  const context = await accessContext()
  const id = form.get('campus')
  if (context && isUuid(id) && context.campuses.some(campus => campus.id === id)) {
    const jar = await cookies()
    jar.set('rh_admin_campus', context.user.id + ':' + id, {
      httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/',
    })
    revalidatePath('/institution', 'layout')
  }
  redirect('/institution/access')
}
