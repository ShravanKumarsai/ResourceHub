import type { Instrumentation } from 'next'

// Only the fixed execution category leaves this process. Never forward headers,
// URLs, exception text, stack traces, user identifiers or form values.
export const onRequestError: Instrumentation.onRequestError = async (_error, _request, context) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NODE_ENV !== 'production') return
  try {
    const { recordSignal } = await import('./lib/notifications/ops-signal')
    await recordSignal(`error_${context.routeType}`)
  } catch {
    // Keep the original error response when monitoring is unavailable.
  }
}
