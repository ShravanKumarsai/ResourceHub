'use client'

import { Children, useEffect, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Settings2 } from 'lucide-react'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'

type Layout = { order: number[]; hidden: number[] }

export function WidgetLayout({ label, labels, children }: { label: string; labels: string[]; children: ReactNode }) {
  const original = labels.map((_, i) => i)
  const key = 'rh:tiles:v1:' + JSON.stringify([label, labels])
  const [layout, setLayout] = useState<Layout>({ order: original, hidden: [] })
  const [temporary, setTemporary] = useState(false)
  const tiles = Children.toArray(children)
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || 'null')
      if (Array.isArray(saved?.order) && Array.isArray(saved.hidden) &&
        saved.order.length === labels.length && labels.every((_, i) => saved.order.includes(i)) &&
        saved.order.some((i: number) => !saved.hidden.includes(i))) setLayout(saved)
    } catch { setTemporary(true) }
  }, [key, labels.length])

  function save(next: Layout) {
    setLayout(next)
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { setTemporary(true) }
  }
  function move(index: number, by: number) {
    const order = [...layout.order]
    order.splice(index + by, 0, ...order.splice(index, 1))
    // Persist before a user can dismiss the sheet or reload on mobile.
    save({ ...layout, order })
  }
  const visible = layout.order.filter(i => !layout.hidden.includes(i))
  const columns = ['','grid-cols-1','grid-cols-2','grid-cols-1 sm:grid-cols-3','grid-cols-2 xl:grid-cols-4','grid-cols-2 xl:grid-cols-5']
  return <div className="grid min-w-0 gap-2">
    <Dialog>
      <DialogTrigger render={<Button className="justify-self-end" variant="outline" size="sm" />}><Settings2 aria-hidden />Customize</DialogTrigger>
      <DialogContent className="max-sm:top-auto max-sm:bottom-0 max-sm:translate-y-0 max-sm:max-w-full max-sm:rounded-b-none max-sm:pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <DialogTitle className="flex items-center gap-2"><Settings2 aria-hidden className="size-5 text-link"/>Overview cards</DialogTitle>
        <DialogDescription>Choose and arrange cards for this browser. Keep at least one visible.</DialogDescription>
        <p role="status" className="text-xs font-medium text-ink-muted">{visible.length} of {labels.length} visible · {temporary ? 'Session only' : 'Saves automatically'}</p>
        <ul className="divide-y divide-line-muted rounded-xl border border-line px-2">{layout.order.map((i, j) => {
          const checked = !layout.hidden.includes(i)
          return <li className="flex items-center gap-1" key={i}>
            <label className="flex min-h-14 min-w-0 flex-1 cursor-pointer items-center gap-2 px-1 font-medium wrap-anywhere has-[:not(:checked)]:text-ink-muted"><input type="checkbox" className="size-5 shrink-0 accent-link" checked={checked}
              disabled={checked && visible.length === 1}
              onChange={() => save({ ...layout, hidden: checked ? [...layout.hidden, i] : layout.hidden.filter(n => i !== n) })} />{labels[i]}</label>
            <Button variant="ghost" size="icon" aria-label={'Move ' + labels[i] + ' up'} disabled={!j} onClick={() => move(j, -1)}><ArrowUp /></Button>
            <Button variant="ghost" size="icon" aria-label={'Move ' + labels[i] + ' down'} disabled={j === labels.length - 1} onClick={() => move(j, 1)}><ArrowDown /></Button>
          </li>
        })}</ul>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="ghost" onClick={() => save({ order: original, hidden: [] })}>Restore defaults</Button>
          <DialogClose render={<Button />}>Done</DialogClose>
        </div>
        {temporary && <p role="status">Changes apply until you leave this page.</p>}
      </DialogContent>
    </Dialog>
    <ul aria-label={label} className={'grid gap-px overflow-hidden rounded-2xl border border-navy bg-navy text-white motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150 ' + (columns[visible.length] || 'sm:grid-cols-3')}>
      {visible.map(i => tiles[i])}
    </ul>
  </div>
}
