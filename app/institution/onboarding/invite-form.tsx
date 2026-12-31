'use client'

import { useActionState } from 'react'
import { ProgressButton } from '@/components/app/action-progress'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { configure } from './actions'

export function InviteForm({ campus }: { campus: string }) {
  const [state, submit, pending] = useActionState(configure.bind(null, campus, 'invite'), {})
  const link = state.token ? new URL('/invite#' + state.token, window.location.origin).href : ''
  return (
    <form action={submit} className="grid gap-3 text-sm">
      <label>
        Verified campus email
        <Input className="mt-1" type="email" name="email" maxLength={254} required />
      </label>
      <label>
        Application type
        <NativeSelect className="mt-1" name="kind">
          <option value="student">Student on roster</option>
          <option value="resource_owner">Resource manager</option>
        </NativeSelect>
      </label>
      <p>
        Links expire after seven days. Reissuing replaces the earlier link for that email and role. Your college
        reviews each application.
      </p>
      <ProgressButton pending={pending} pendingLabel="Creating…" type="submit">
        Create invitation link
      </ProgressButton>
      {state.error && <p role="alert">{state.error}</p>}
      {link && !pending && (
        <label role="status">
          Copy now and send privately to the invited address.
          <Input readOnly value={link} onFocus={(event) => event.target.select()} />
        </label>
      )}
    </form>
  )
}
