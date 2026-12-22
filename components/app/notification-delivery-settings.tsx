'use client'

import { useId, useState } from 'react'
import { BellRing, Check, LoaderCircle, Mail, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

type Props = {
  emailEnabled: boolean
  pushEnabled: boolean
  emailAvailable: boolean
  pushAvailable: boolean
}

function DeliverySwitch({
  title, description, icon: Icon, checked, busy, disabled, onChange,
}: {
  title: string
  description: string
  icon: LucideIcon
  checked: boolean
  busy: boolean
  disabled: boolean
  onChange: () => void
}) {
  const id = useId()
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-busy={busy}
      aria-label={title}
      aria-describedby={id}
      disabled={disabled}
      onClick={onChange}
      className="group flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg py-3 text-left disabled:cursor-default"
    >
      <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        <span id={id} className="mt-0.5 block text-xs leading-5 text-muted-foreground">
          {busy ? 'Saving…' : description}
        </span>
      </span>
      <span
        aria-hidden
        className={cn(
          'flex h-6 w-11 shrink-0 items-center rounded-full p-[3px] transition-colors',
          checked ? 'bg-primary' : 'bg-muted-foreground/65',
          disabled && !busy && 'opacity-50',
        )}
      >
        <span
          className={cn(
            'grid size-[18px] place-items-center rounded-full bg-white text-primary shadow-sm',
            'motion-safe:transition-[translate,width] motion-safe:duration-200 motion-safe:ease-out',
            'motion-safe:group-enabled:group-active:w-6',
            checked && 'translate-x-5 motion-safe:group-enabled:group-active:translate-x-3.5',
          )}
        >
          {busy ? <LoaderCircle className="size-3 motion-safe:animate-spin" /> : checked && <Check className="size-3" />}
        </span>
      </span>
    </button>
  )
}

function decodeVapidKey(value: string) {
  const padding = '='.repeat((4 - (value.length % 4)) % 4)
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))
}

async function updatePreference(value: Record<string, boolean>) {
  const response = await fetch('/api/notifications/preferences', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(value),
  })
  if (!response.ok) {
    const result = await response.json().catch(() => null)
    throw new Error(result?.error || 'preferences_unavailable')
  }
}

async function connectBrowser() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    throw new Error('push_unsupported')
  }

  // Ask directly from the gesture, before making any asynchronous requests.
  if (await Notification.requestPermission() !== 'granted') {
    throw new Error('notification_permission_denied')
  }

  const response = await fetch('/api/notifications/subscription', { cache: 'no-store' })
  const config = await response.json()
  if (!response.ok || !config.pushAvailable || !config.vapidPublicKey) {
    throw new Error('push_delivery_not_configured')
  }

  await navigator.serviceWorker.register('/service-worker.js')
  const registration = await navigator.serviceWorker.ready
  const existing = await registration.pushManager.getSubscription()
  const subscription = existing ?? await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: decodeVapidKey(config.vapidPublicKey),
  })

  const saved = await fetch('/api/notifications/subscription', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subscription: subscription.toJSON() }),
  })
  if (!saved.ok) {
    const result = await saved.json().catch(() => null)
    throw new Error(result?.error || 'subscription_unavailable')
  }
}

async function removeBrowser() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return
  const registration = await navigator.serviceWorker.getRegistration('/')
  const subscription = await registration?.pushManager.getSubscription()
  if (!subscription) return
  const response = await fetch('/api/notifications/subscription', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint: subscription.endpoint }),
  })
  if (!response.ok) throw new Error('subscription_unavailable')
  const { removed } = await response.json()
  if (removed) await subscription.unsubscribe()
}

export function NotificationDeliverySettings({
  emailEnabled: initialEmailEnabled,
  pushEnabled: initialPushEnabled,
  emailAvailable,
  pushAvailable,
}: Props) {
  const [emailEnabled, setEmailEnabled] = useState(initialEmailEnabled)
  const [pushEnabled, setPushEnabled] = useState(initialPushEnabled)
  const [saving, setSaving] = useState<'email' | 'push' | null>(null)

  async function toggleEmail() {
    setSaving('email')
    try {
      await updatePreference({ emailEnabled: !emailEnabled })
      setEmailEnabled(!emailEnabled)
    } catch (error) {
      toast.error(error instanceof Error && error.message === 'verified_email_required'
        ? 'Confirm your email address before enabling email alerts.'
        : 'Email preferences could not be saved.')
    } finally {
      setSaving(null)
    }
  }

  async function savePush(enabled: boolean) {
    setSaving('push')
    try {
      if (enabled) await connectBrowser()
      await updatePreference({ pushEnabled: enabled })
      setPushEnabled(enabled)
      if (enabled) {
        toast.success('This browser is connected.')
      } else {
        await removeBrowser().catch(() =>
          toast.warning('Push is off, but this device could not be removed.'),
        )
      }
    } catch (error) {
      const code = error instanceof Error ? error.message : ''
      toast.error(
        code === 'push_unsupported' ? 'This browser does not support push notifications.'
          : code === 'notification_permission_denied' ? 'Allow notifications in browser settings and try again.'
          : code === 'push_subscription_limit_reached' ? 'Your five connected devices are already in use.'
          : 'Push preferences could not be saved. Please try again.',
      )
    } finally {
      setSaving(null)
    }
  }

  return (
    <section aria-labelledby="notification-delivery-heading" className="surface-panel p-5">
      <h2 id="notification-delivery-heading" className="font-semibold">Delivery preferences</h2>
      <p className="mt-1 mb-3 text-sm text-muted-foreground">You’ll always see updates in your inbox.</p>
      <div className="divide-y divide-border border-t">
        <DeliverySwitch
          title="Email notifications"
          icon={Mail}
          checked={emailEnabled}
          busy={saving === 'email'}
          disabled={saving !== null || (!emailAvailable && !emailEnabled)}
          description={emailAvailable ? 'Send updates to your verified email.' : 'Email delivery is unavailable.'}
          onChange={() => void toggleEmail()}
        />
        <DeliverySwitch
          title="Browser push notifications"
          icon={BellRing}
          checked={pushEnabled}
          busy={saving === 'push'}
          disabled={saving !== null || (!pushAvailable && !pushEnabled)}
          description={!pushAvailable ? 'Push delivery is unavailable.'
            : pushEnabled ? 'Turn off to pause alerts on all your devices.' : 'Turn on to connect this browser.'}
          onChange={() => void savePush(!pushEnabled)}
        />
      </div>
      {pushAvailable && pushEnabled && (
        <button
          type="button"
          disabled={saving !== null}
          onClick={() => void savePush(true)}
          className="ml-8 text-sm font-medium text-primary underline underline-offset-4 disabled:opacity-50"
        >
          Connect this browser
        </button>
      )}
    </section>
  )
}
