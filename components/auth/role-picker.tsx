'use client'

import { BriefcaseBusiness, Building2, GraduationCap } from 'lucide-react'
import type { WorkspaceId } from '@/lib/auth/access'
import { cn } from '@/lib/utils'

const OPTIONS = [
  { value: 'student', label: 'Student', hint: 'Students and researchers', icon: GraduationCap },
  { value: 'resource_manager', label: 'Manager', hint: 'Resource managers', icon: BriefcaseBusiness },
  { value: 'institution_admin', label: 'Admin', hint: 'Institution administrators', icon: Building2 },
] as const

export function RolePicker({
  value,
  onChange,
  disabled,
}: {
  value: WorkspaceId
  onChange: (workspace: WorkspaceId) => void
  disabled?: boolean
}) {
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-2 text-sm font-medium">Workspace</legend>
      <div className="grid grid-cols-3 gap-1 rounded-2xl bg-surface p-1">
        {OPTIONS.map(({ value: option, label, hint, icon: Icon }) => (
          <label
            key={option}
            className={cn(
              'flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border py-3 text-[13px] font-medium transition duration-200',
              'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-teal motion-safe:active:scale-95',
              value === option
                ? 'border-line bg-card text-teal shadow-sm'
                : 'border-transparent text-ink-muted hover:text-ink',
            )}
            title={hint}
          >
            <input
              type="radio"
              name="workspace"
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
              className="sr-only"
            />
            <Icon className="size-5" aria-hidden="true" />
            {label}
          </label>
        ))}
      </div>
      <p className="text-ink-muted mt-2 text-xs" aria-live="polite">
        {OPTIONS.find((option) => option.value === value)?.hint} with an approved membership
      </p>
    </fieldset>
  )
}
