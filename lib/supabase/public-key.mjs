// Restrict the client configuration to Supabase publishable keys or legacy
// anon keys. This is a configuration check only. Supabase verifies tokens.
export function isPublishableKey(value) {
  if (typeof value !== 'string') return false
  const key = value.trim()
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return true

  const parts = key.split('.')
  if (parts.length !== 3 || parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))) return false
  try {
    const payload = JSON.parse(atob(parts[1].replaceAll('-', '+').replaceAll('_', '/')))
    return payload?.role === 'anon'
  } catch {
    return false
  }
}
