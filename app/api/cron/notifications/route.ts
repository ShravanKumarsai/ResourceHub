import { recordSignal } from '@/lib/notifications/ops-signal'
import { jsonResponse } from '@/lib/notifications/api'
import { createAdminClient } from '@/lib/notifications/admin-client'
import {
  getNotificationDeliveryReadiness,
  isCronSecretConfigured,
  isNotificationSchedulerConfigured,
} from '@/lib/notifications/config'
import { isAuthorizedCronRequest } from '@/lib/notifications/cron-auth'
import {
  MAX_NOTIFICATION_BATCH_SIZE,
  processClaimedNotificationJobs,
  type ClaimedNotificationJob,
} from '@/lib/notifications/delivery-core'
import {
  sendNotificationEmail,
  sendNotificationPush,
} from '@/lib/notifications/delivery-providers'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

async function runCron(request: Request) {
  if (!isCronSecretConfigured()) {
    return jsonResponse({ error: 'cron_not_configured' }, 503)
  }
  if (
    !isAuthorizedCronRequest(
      request.headers.get('authorization'),
      process.env.CRON_SECRET,
    )
  ) {
    return jsonResponse({ error: 'unauthorized' }, 401)
  }

  const readiness = getNotificationDeliveryReadiness()
  const channels: string[] = []
  if (readiness.emailAvailable) channels.push('email')
  if (readiness.pushAvailable) channels.push('push')

  if (!isNotificationSchedulerConfigured()) {
    return jsonResponse({ error: 'notification_scheduler_not_configured' }, 503)
  }

  let outcome: 'worker_failed' | 'worker_partial' | 'worker_complete' = 'worker_failed'
  try {
    const admin = createAdminClient()
    const { error: expiryError } = await admin.rpc('process_waiting_list_expiry')
    if (expiryError) return jsonResponse({ error: 'waiting_list_expiry_unavailable' }, 503)

    const { data: lateFlagsCreated, error: lateFlagsError } = await admin.rpc(
      'process_overdue_handover_flags',
      { p_limit: MAX_NOTIFICATION_BATCH_SIZE },
    )
    if (lateFlagsError || typeof lateFlagsCreated !== 'number') {
      return jsonResponse({ error: 'late_return_processing_unavailable' }, 503)
    }

    const { data: reminders, error: reminderError } = await admin.rpc('case_expiry_reminders')
    if (reminderError) console.error('Access reminder processing unavailable.')

    const { data: scheduledCount, error: scheduleError } = await admin.rpc(
      'queue_scheduled_booking_notifications',
    )
    if (scheduleError || typeof scheduledCount !== 'number') {
      return jsonResponse({ error: 'scheduled_notifications_unavailable' }, 503)
    }

    if (channels.length === 0) {
      outcome = reminderError ? 'worker_partial' : 'worker_complete'
      return jsonResponse({
        claimed: 0,
        sent: 0,
        retrying: 0,
        skipped: 0,
        finishErrors: 0,
        lateFlagsCreated,
        scheduledNotifications: scheduledCount, accessReminders: reminders,
        deliveryConfigured: false,
      })
    }

    const { data, error } = await admin.rpc('claim_notification_delivery_jobs', {
      p_channels: channels,
      p_limit: MAX_NOTIFICATION_BATCH_SIZE,
    })

    if (error) {
      return jsonResponse({ error: 'delivery_queue_unavailable' }, 503)
    }

    const jobs = (data ?? []) as ClaimedNotificationJob[]
    const summary = await processClaimedNotificationJobs(jobs, {
      deliver(job) {
        return job.channel === 'email'
          ? sendNotificationEmail(admin, job)
          : sendNotificationPush(admin, job)
      },
      async finish(job, result) {
        const { data: finished, error: finishError } = await admin.rpc(
          'finish_notification_delivery_job',
          {
            p_id: job.id,
            p_outcome: result.outcome,
            p_error_code: result.errorCode ?? null,
            p_provider_message_id: result.providerMessageId ?? null,
          },
        )

        if (finishError) {
          throw new Error('delivery_outcome_persist_failed')
        }

        return finished
      },
    })

    outcome = reminderError || summary.finishErrors || summary.retrying ? 'worker_partial' : 'worker_complete'
    return jsonResponse({
      ...summary,
      lateFlagsCreated,
      scheduledNotifications: scheduledCount, accessReminders: reminders,
      deliveryConfigured: true,
    })
  } catch {
    console.error('Notification delivery worker failed.')
    return jsonResponse({ error: 'notification_delivery_unavailable' }, 503)
  } finally {
    if (!await recordSignal(outcome)) console.error('Notification worker status unavailable.')
  }
}

export async function GET(request: Request) {
  return runCron(request)
}

export async function POST(request: Request) {
  return runCron(request)
}
