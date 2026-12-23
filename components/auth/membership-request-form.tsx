'use client'

import { useActionState, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { ProgressButton } from '@/components/app/action-progress'
import { NativeSelect } from '@/components/ui/native-select'
import {
  submitMembershipRequestAction,
  type MembershipRequestState,
} from '@/app/auth/status/actions'

interface InstitutionOption {
  id: string
  name: string
}

export function MembershipRequestForm({ institutions }: { institutions: InstitutionOption[] }) {
  const [institutionId, setInstitutionId] = useState(institutions.length === 1 ? institutions[0].id : '')
  const [requestedRole, setRequestedRole] = useState<'student' | 'resource_owner'>('student')
  const initialState: MembershipRequestState = { status: 'idle', message: '' }
  const [state, formAction, isSubmitting] = useActionState(
    submitMembershipRequestAction,
    initialState,
  )

  useEffect(() => {
    if (state.status === 'success') toast.success(state.message)
  }, [state])

  return (
    <form action={formAction} className="space-y-3">
      <label htmlFor="membership-institution" className="block text-[13px] font-medium">
        Request membership at
      </label>
      <NativeSelect
        id="membership-institution"
        name="institution_id"
        value={institutions.some((item) => item.id === institutionId) ? institutionId : ''}
        required
        onChange={(event) => setInstitutionId(event.target.value)}
        disabled={isSubmitting}
      >
        <option value="" disabled>Choose an institution</option>
        {institutions.map((institution) => (
          <option key={institution.id} value={institution.id}>
            {institution.name}
          </option>
        ))}
      </NativeSelect>
      <label htmlFor="membership-role" className="block text-[13px] font-medium">
        Role you are applying for
      </label>
      <NativeSelect
        id="membership-role"
        name="requested_role"
        value={requestedRole}
        onChange={(event) =>
          setRequestedRole(event.target.value as 'student' | 'resource_owner')
        }
        disabled={isSubmitting}
      >
        <option value="student">Student / Researcher</option>
        <option value="resource_owner">Equipment manager</option>
      </NativeSelect>
      {state.message ? (
        <p
          role={state.status === 'error' ? 'alert' : 'status'}
          className={`text-[13px] ${
            state.status === 'error' ? 'text-status-rejected' : 'text-status-approved'
          }`}
        >
          {state.message}
        </p>
      ) : null}
      <ProgressButton type="submit" pending={isSubmitting} pendingLabel="Submitting…" disabled={!institutionId}>
        Request membership
      </ProgressButton>
    </form>
  )
}
