'use server'

import { revalidatePath } from 'next/cache'
import { getResourceViewer } from '@/lib/resources/queries'
import { isResourceId } from '@/lib/resources/resource-id'

export async function setResourceFavorite(resourceId: string, saved: boolean) {
  if (!isResourceId(resourceId) || typeof saved !== 'boolean') {
    return { error: 'The selected resource is invalid.' }
  }

  const { supabase, user } = await getResourceViewer()
  if (!user) return { authenticated: false }

  if (saved) {
    const { error } = await supabase.from('resource_favorites').insert({
      user_id: user.id,
      resource_id: resourceId,
    })
    if (error?.code === '42501') {
      return { error: 'This resource is no longer available to save.' }
    }
    // The (user_id, resource_id) primary key makes repeated saves idempotent.
    if (error && error.code !== '23505') throw error
  } else {
    const { error } = await supabase
      .from('resource_favorites')
      .delete()
      .eq('user_id', user.id)
      .eq('resource_id', resourceId)
    if (error) throw error
  }

  revalidatePath('/explore')
  revalidatePath('/student/explore')
  revalidatePath('/student/saved')
  revalidatePath(`/resources/${resourceId}`)
  revalidatePath(`/student/explore/${resourceId}`)
  return { authenticated: true, saved }
}
