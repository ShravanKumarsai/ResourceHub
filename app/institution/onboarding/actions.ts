'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { accessContext } from '../access/context'
import { campusSetup } from '@/lib/resources/campus-setup'
import { isUuid } from '@/lib/auth/access'

export async function saveSetup(form: FormData) {
  const context = await accessContext()
  if (!context || form.get('institution_id') !== context.institution.id) redirect('/institution/access')
  const field = (name: string) => String(form.get(name) ?? '').trim()
  const action = field('action')
  if (!['brand','lab','unassign','invite','revoke'].includes(action)) redirect('/institution/onboarding')
  const data = await campusSetup<boolean | string>(action, {
    institution_id: context.institution.id, resource_id: field('resource_id') || null,
    mark: field('mark'), latitude: field('latitude'), longitude: field('longitude'), accent: field('accent'),
    department: field('department'), lab: field('lab'), methods: field('methods'), samples: field('samples'),
    precision_note: field('precision_note'), email: field('email'), kind: field('kind'), id: field('id') || null,
  })
  if (!data) redirect('/institution/onboarding?result=error#' + (action === 'revoke' ? 'invite' : action))
  revalidatePath('/institution/onboarding')
  revalidatePath('/universities', 'layout')
  const step = isUuid(data) || action === 'revoke' ? 'invite' : action === 'unassign' ? 'lab' : action
  redirect('/institution/onboarding?result=saved#' + step)
}
