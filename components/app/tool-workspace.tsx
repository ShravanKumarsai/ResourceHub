import type { ReactNode } from 'react'

export function ToolWorkspace({ area, links, children }: { area: string; links?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-5 wrap-anywhere [&_[id]]:scroll-mt-24">
      {links && <nav aria-label={area} className="flex flex-wrap gap-x-5 border-b border-line text-sm font-medium [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a]:gap-2 [&_a]:border-b-2 [&_a]:border-transparent [&_a:hover]:text-link [&_a[aria-current]]:border-action [&_a[aria-current]]:text-link">
        {links}
      </nav>}
      {children}
    </div>
  )
}

export function JumpLinks({ sections }: { sections: Record<string, string> }) {
  return <nav aria-label="On this page" className="flex flex-wrap gap-x-5 border-y border-line py-1 text-sm font-medium">
    {Object.entries(sections).map(([id, title]) =>
      <a key={id} href={'#' + id} className="inline-flex min-h-11 items-center text-link underline-offset-4 hover:underline">{title}</a>
    )}
  </nav>
}
