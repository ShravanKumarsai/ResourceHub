import { ChevronDown, CircleHelp } from 'lucide-react'

export function TaskGuide({ title, steps }: { title: string; steps: [string, string][] }) {
  return (
    <details className="group rounded-xl border border-line bg-white open:shadow-sm">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2.5 rounded-xl px-4 py-2 text-sm font-semibold hover:text-link [&::-webkit-details-marker]:hidden">
        <CircleHelp className="size-4 shrink-0 text-link" aria-hidden />
        {title}
        <ChevronDown aria-hidden className="ml-auto size-4 shrink-0 motion-safe:transition-transform group-open:rotate-180" />
      </summary>
      <ol className="grid gap-4 border-t border-line p-4 text-sm lg:grid-cols-3 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150">
        {steps.map(([label, hint], index) => (
          <li key={label} className="flex items-start gap-3">
            <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-teal-soft text-xs font-semibold text-link">{index + 1}</span>
            <div><strong className="font-semibold">{label}</strong><p className="mt-1 leading-5 text-ink-muted">{hint}</p></div>
          </li>
        ))}
      </ol>
    </details>
  )
}
