'use client'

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
  return <form action={submit} className="min-w-0 space-y-3 text-sm [&_input]:min-h-11 [&_label]:grid [&_label]:gap-1 [&_label]:font-medium [&_select]:h-11">
    {children}
    <ProgressButton type="submit" pending={pending} pendingLabel="Saving…" variant={danger ? 'outline' : 'default'} size="lg">{label}</ProgressButton>
    {state.error && <p role="alert" className="text-status-rejected">{state.error}</p>}
    {state.message && <p role="status" className="text-status-approved">{state.message}</p>}
  </form>
}
