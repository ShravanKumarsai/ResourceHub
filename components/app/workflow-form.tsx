'use client'

import { CircleAlert, CircleCheck } from 'lucide-react'
import { useActionState } from 'react'
import { ProgressButton } from '@/components/app/action-progress'

export type Feedback = { error?: string; message?: string }
export function WorkflowForm({ action, children, label, danger }: {
  action: (previous: Feedback, data: FormData) => Promise<Feedback>
  children?: React.ReactNode
  label: string
  danger?: boolean
}) {
  const [state, submit, pending] = useActionState(action, {})
  return <form action={submit} className="min-w-0 space-y-4 text-sm [&_input:not([type=checkbox])]:min-h-11 [&_input[type=checkbox]]:size-5 [&_label]:grid [&_label]:min-w-0 [&_label]:gap-1.5 [&_label]:font-medium [&_label:has(input[type=checkbox])]:min-h-11 [&_label:has(input[type=checkbox])]:cursor-pointer [&_label:has(input[type=checkbox])]:gap-3 [&_select]:h-11">
    {children}
    <ProgressButton type="submit" pending={pending} pendingLabel="Saving…" className="h-auto min-h-11 max-w-full py-2 whitespace-normal max-sm:w-full" variant={danger ? 'destructive' : 'default'} size="lg">{label}</ProgressButton>
    {!pending && state.error && <p role="alert" className="flex items-start gap-2 rounded-lg bg-status-rejected-bg p-3 text-status-rejected"><CircleAlert aria-hidden className="size-5 shrink-0" />{state.error}</p>}
    {!pending && state.message && <p role="status" className="flex items-start gap-2 rounded-lg bg-status-approved-bg p-3 text-status-approved"><CircleCheck aria-hidden className="size-5 shrink-0" />{state.message}</p>}
  </form>
}
