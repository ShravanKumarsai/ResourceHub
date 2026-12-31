import 'server-only'
import { createAdminClient } from './admin-client'

type Signal = 'worker_complete' | 'worker_failed' | 'worker_partial' | 'scanner_complete' |
  'error_render' | 'error_route' | 'error_action' | 'error_proxy'

// Recording a signal must never mask an application error or retry delivery.
export async function recordSignal(event: Signal): Promise<boolean> {
  try {
    const result = await createAdminClient().rpc('ops_signal', { p_event: event })
      .abortSignal(AbortSignal.timeout(1500))
    return !result.error && result.data === true
  } catch {
    return false
  }
}
