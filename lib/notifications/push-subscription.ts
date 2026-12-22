// Keep the delivery worker and registration route aligned with the database RPC.
// Recheck persisted endpoints before any outbound network request.
export function isPushEndpoint(endpoint: unknown): endpoint is string {
  if (
    typeof endpoint !== 'string' ||
    endpoint.length > 2048 ||
    !/^https:\/\/[a-zA-Z0-9.-]+\/[^\s#\\]+$/.test(endpoint)
  ) return false

  try {
    const { hostname } = new URL(endpoint)
    return hostname === 'fcm.googleapis.com' ||
      hostname === 'web.push.apple.com' ||
      hostname === 'push.services.mozilla.com' ||
      hostname.endsWith('.push.services.mozilla.com') ||
      hostname === 'notify.windows.com' ||
      hostname.endsWith('.notify.windows.com')
  } catch {
    return false
  }
}

type PushSubscriptionFields = { endpoint: string; p256dh: string; auth: string }

export function isValidSubscription(fields: {
  endpoint: unknown
  p256dh: unknown
  auth: unknown
}): fields is PushSubscriptionFields {
  // Web Push uses an uncompressed 65-byte public key and a 16-byte auth
  // secret. PushSubscription.toJSON() encodes both as unpadded base64url.
  return isPushEndpoint(fields.endpoint) &&
    typeof fields.p256dh === 'string' &&
    /^[A-Za-z0-9_-]{87}$/.test(fields.p256dh) &&
    Buffer.from(fields.p256dh, 'base64url')[0] === 4 &&
    typeof fields.auth === 'string' &&
    /^[A-Za-z0-9_-]{22}$/.test(fields.auth)
}
