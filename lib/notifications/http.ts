// Read the stream incrementally so chunked uploads cannot bypass the byte limit.
export async function readJsonBody(
  request: Request,
  maxBytes = 4096,
): Promise<unknown | null> {
  const type = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase()
  const length = request.headers.get('content-length')
  if (
    type !== 'application/json' ||
    (length !== null && (!/^\d+$/.test(length) || Number(length) > maxBytes)) ||
    !request.body
  ) {
    return null
  }

  const reader = request.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let bytes = 0
  let text = ''

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > maxBytes) {
        await reader.cancel()
        return null
      }
      text += decoder.decode(value, { stream: true })
    }
    return JSON.parse(text + decoder.decode()) as unknown
  } catch {
    return null
  } finally {
    reader.releaseLock()
  }
}

export function isSameOriginMutation(request: Request) {
  const origin = request.headers.get('origin')
  const site = request.headers.get('sec-fetch-site')
  if (!origin || (site && site !== 'same-origin')) return false

  // Next may use a local listener address in request.url. The proxy must
  // preserve Host. Never substitute a caller-supplied X-Forwarded-Host.
  const target = new URL(request.url)
  const host = request.headers.get('host')?.toLowerCase() ?? target.host
  return origin === `${target.protocol}//${host}`
}
