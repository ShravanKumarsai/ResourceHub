import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'

const PAGE_SIZE = 30
type NotificationRow = Database['public']['Tables']['notifications']['Row']
export type NotificationItem = Pick<NotificationRow, 'id' | 'title' | 'body' | 'details' | 'created_at' | 'read_at'>

export async function getInboxPage(
  supabase: SupabaseClient<Database>,
  recipientId: string,
  before?: Pick<NotificationItem, 'created_at' | 'id'>,
) {
  const query = supabase
    .from('notifications')
    .select('id, title, body, details, created_at, read_at')
    .eq('recipient_id', recipientId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(PAGE_SIZE + 1)

  // Both cursor fields come from the last returned database record. The ID
  // breaks ties when a scheduled batch was inserted in one transaction.
  if (before) {
    query.or(`created_at.lt.${before.created_at},and(created_at.eq.${before.created_at},id.lt.${before.id})`)
  }
  const { data, error } = await query
  if (error) throw error
  return { items: data.slice(0, PAGE_SIZE), hasMore: data.length > PAGE_SIZE }
}
