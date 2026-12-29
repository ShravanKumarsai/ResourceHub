'use client'

import { useActionState, useState } from 'react'
import { savePolicy } from '@/app/owner/access/actions'
import { ProgressButton } from '@/components/app/action-progress'
import { NativeSelect } from '@/components/ui/native-select'
import { Input } from '@/components/ui/input'
import { modes, type ResourcePolicy, type Mode } from '@/lib/resources/campus'
import { formatPrice } from '@/lib/format'

const guidance: Record<Mode, string> = {
  internal: 'Students need current enrollment approval at this institution.',
  external: 'Campus students can book. Visiting students need home endorsement and host approval. Researchers apply directly.',
  partners: 'Campus students and students from active partner institutions can book. Partner students need both institutions’ approval.',
  department: 'Only students with verified enrollment in this department can book.',
  restricted: 'Everyone needs an approved research application for this resource, including students at this institution.',
}

export function AccessForm({ id, policy, departments, baseRate }: {
  id: string
  policy?: ResourcePolicy
  departments: string[]
  baseRate: number
}) {
  const [mode, setMode] = useState<Mode>(policy?.mode ?? 'internal')
  const [state, action, pending] = useActionState(savePolicy, {})
  const [dirty, setDirty] = useState(false)
  const unavailable = mode === 'department' && departments.length === 0
  return (
    <form action={action} onChange={() => setDirty(true)} onSubmit={() => setDirty(false)} className="space-y-4">
      <input type="hidden" name="resource" value={id} />
      <fieldset className="min-w-0 space-y-4 text-sm" disabled={pending}>
        <label className="grid gap-2 font-medium">Who can book
          <NativeSelect name="mode" value={mode} onChange={e => setMode(e.target.value as Mode)} className="h-11">
            {Object.entries(modes).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
          </NativeSelect>
        </label>
        <p className="text-ink-muted leading-6">{guidance[mode]} Training and booking approvals still apply.</p>
        {mode === 'department' && (
          unavailable ? <p role="alert">Ask an institution administrator to add departments first.</p> :
            <label className="grid gap-2 font-medium">Department
              <NativeSelect name="department" required defaultValue={policy?.department ?? ''} className="h-11">
                <option value="">Choose department</option>
                {departments.map(item => <option key={item}>{item}</option>)}
              </NativeSelect>
            </label>
        )}
        {(mode === 'external' || mode === 'partners' || mode === 'restricted') && (
          <div className="space-y-3 rounded-xl bg-canvas p-4">
            {mode !== 'partners' && (
              <label className="grid gap-2 font-medium">{mode === 'restricted' ? 'Researcher' : 'Visitor'} rate (₹ per hour)
                <Input name="visitor_rate" type="number" min={0} max={99999999.99} step="0.01" inputMode="decimal"
                  placeholder={formatPrice(baseRate)} defaultValue={policy?.visitor_rate ?? ''} />
              </label>
            )}
            {mode !== 'restricted' && (
              <label className="grid gap-2 font-medium">Partner student rate (₹ per hour)
                <Input name="partner_rate" type="number" min={0} max={99999999.99} step="0.01" inputMode="decimal"
                  defaultValue={policy?.partner_rate ?? ''} />
              </label>
            )}
            <p className="text-ink-muted text-[13px] leading-5">
              Enter 0 for free access. Blank rates use the base rate of {formatPrice(baseRate)}.
              {mode === 'external' && ' If you set a visitor rate, it also applies to partners unless you set a partner rate.'}
            </p>
          </div>
        )}
      </fieldset>
      <p className="text-sm leading-6 text-ink-muted">Changes may affect existing approvals. Check upcoming bookings before limiting access.</p>
      {!dirty && !pending && state.error && <p role="alert" className="text-sm text-status-rejected">{state.error}</p>}
      {!dirty && !pending && state.saved && <p role="status" className="text-sm text-status-approved">Access and pricing saved.</p>}
      <ProgressButton type="submit" disabled={unavailable} pending={pending} pendingLabel="Saving policy…">Save access & pricing</ProgressButton>
    </form>
  )
}
