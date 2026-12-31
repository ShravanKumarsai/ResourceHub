'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { Database } from '@/lib/supabase/database.types'

type Preview = Database['public']['Functions']['booking_choice_preview']['Returns']

export function useChoicePreview(resource: string, ranges: {start:string; end:string}[], revision = 0) {
  const key = JSON.stringify([resource, ranges, revision])
  const [result, setResult] = useState<{ key:string; data: Preview | null }>()
  useEffect(() => {
    const [id, slots] = JSON.parse(key) as [string, typeof ranges]
    if (!slots.length) return
    const abort = new AbortController()
    const timer = setTimeout(() => {
      void createClient().rpc('booking_choice_preview', {
        p_resource_id:id, p_starts:slots.map(s=>s.start), p_ends:slots.map(s=>s.end),
      }).abortSignal(abort.signal).then(({ data }) => {
        if (!abort.signal.aborted) setResult({key, data})
      })
    }, 120)
    return () => { clearTimeout(timer); abort.abort() }
  }, [key])
  return result?.key === key ? result.data : undefined
}
