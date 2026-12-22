import 'server-only'
import { NextResponse } from 'next/server'
import { getOptionalSupabaseConfig } from '@/lib/supabase/config'
import { createClient } from '@/lib/supabase/server'

export function jsonResponse(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}

export async function getNotificationAuth() {
  if (!getOptionalSupabaseConfig()) {
    return jsonResponse({ error: 'notification_service_unavailable' }, 503)
  }

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.auth.getUser()
    if (error || !data.user) {
      return jsonResponse({ error: 'authentication_required' }, 401)
    }
    return { supabase, user: data.user }
  } catch {
    return jsonResponse({ error: 'notification_service_unavailable' }, 503)
  }
}
