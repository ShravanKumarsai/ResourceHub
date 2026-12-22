import { CheckCheck } from 'lucide-react'
import { NotificationList } from '@/components/app/notification-list'
import { NotificationDeliverySettings } from '@/components/app/notification-delivery-settings'
import { PageHeader } from '@/components/page-header'
import { requireInstitutionAdmin } from '@/lib/auth/institution-admin'
import { requireWorkspaceRole } from '@/lib/auth/workspace'
import { getNotificationDeliveryReadiness } from '@/lib/notifications/config'
import { getInboxPage } from '@/lib/notifications/inbox'
import type { Role } from '@/lib/types'

export async function NotificationCenter({ role }: { role: Role }) {
  const { supabase, user } =
    role === 'institution'
      ? await requireInstitutionAdmin()
      : await requireWorkspaceRole(role === 'student' ? 'student' : 'resource_manager')

  const [inbox, { data: preferences, error: preferencesError }] = await Promise.all([
    getInboxPage(supabase, user.id),
    supabase
      .from('notification_preferences')
      .select('email_enabled, push_enabled')
      .eq('user_id', user.id)
      .maybeSingle(),
  ])
  const readiness = getNotificationDeliveryReadiness()

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description="Booking updates, handovers and decisions about your institutional access."
      />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-label="Notification messages" className="surface-panel min-w-0 overflow-hidden">
          {inbox.items.length ? (
            <NotificationList key={user.id} recipientId={user.id} initialPage={inbox} />
          ) : (
            <div className="flex flex-col items-center px-6 py-14 text-center">
              <span className="flex size-12 items-center justify-center rounded-full bg-accent text-primary">
                <CheckCheck className="size-6" aria-hidden="true" />
              </span>
              <h2 className="mt-4 font-semibold">You’re all caught up</h2>
              <p className="mt-1 text-sm text-muted-foreground">New updates will appear here.</p>
            </div>
          )}
        </section>
        {preferencesError ? (
          <p role="status" className="surface-panel p-5 text-sm">Delivery preferences are temporarily unavailable.</p>
        ) : (
          <NotificationDeliverySettings
            key={user.id}
            emailEnabled={preferences?.email_enabled ?? false}
            pushEnabled={preferences?.push_enabled ?? false}
            emailAvailable={readiness.emailAvailable}
            pushAvailable={readiness.pushAvailable}
          />
        )}
      </div>
    </div>
  )
}
