import 'server-only'
import { verifyImage } from './decode'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'
import { validateUploadBytes } from './validate'

type Bucket = 'incident-evidence' | 'handover-evidence' | 'resource-images'
type Client = SupabaseClient<Database>

export function evidenceUrl(kind: 'handover' | 'incident', report: string, index: number) {
  // A pointer, never a bearer credential. The download rechecks session and both RLS policies.
  return '/api/evidence?' + new URLSearchParams({ kind, report, index: String(index) })
}

export async function readValidatedObject(client: Client, bucket: Bucket, path: string) {
  if (!/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)+\.(jpg|png|webp|pdf)$/.test(path) || path.length > 512) {
    throw new Error('Invalid attachment name.')
  }
  const {data: file, error} = await client.storage.from(bucket).download(path)
  if (error || !file) throw new Error('The uploaded file could not be verified. Try uploading again.')
  const bytes = await validateUploadBytes(file, bucket === 'resource-images' ? 'resource' : 'evidence', path)
  if (file.type !== 'application/pdf') {
    await verifyImage(bytes, file.type)
  }
  return file
}

export async function verifyEvidence(client: Client, bucket: Exclude<Bucket,'resource-images'>, paths: string[]) {
  if (new Set(paths).size !== paths.length || paths.length > 8) throw new Error('Choose up to eight distinct attachments.')
  // Do not hold an entire batch of originals and decoded images in memory.
  for (const path of paths) await readValidatedObject(client, bucket, path)
}
