import type { ReactNode } from 'react'

export function UtilityPanel({ children, icon, title }: { children: ReactNode; icon: ReactNode; title: string }) {
  return <div className="bg-canvas px-4 py-8 sm:py-16">
    <section className="surface-panel mx-auto max-w-lg space-y-5 p-5 text-sm leading-6 wrap-anywhere sm:p-8">
      <div className="flex items-center gap-3">
        <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-xl bg-navy text-emphasis">{icon}</span>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
      </div>
      {children}
    </section>
  </div>
}
