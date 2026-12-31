'use client'

import { Children, useEffect, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, SlidersHorizontal } from 'lucide-react'
import { Sheet, SheetContent, SheetTitle, SheetTrigger, SheetDescription } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'

export function WidgetLayout({
  title,
  labels,
  children,
}: {
  title: string
  labels: string[]
  children: ReactNode
}) {
  const key = 'rh:widgets:v1:' + title
  const [order, setOrder] = useState(labels)
  const [hidden, setHidden] = useState<string[]>([])
  const [localOnly, setLocalOnly] = useState(false)
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
      if (!saved || !Array.isArray(saved.order) || !Array.isArray(saved.hidden)) return
      const list = Array.from(new Set<string>([...saved.order, ...labels])).filter((s) => labels.includes(s))
      setOrder(list)
      setHidden(list.filter((s) => saved.hidden.includes(s)).slice(0, list.length - 1))
    } catch {
      setLocalOnly(true)
    }
  }, [key, labels])
  function save(order: string[], hidden: string[]) {
    setOrder(order)
    setHidden(hidden)
    try {
      localStorage.setItem(key, JSON.stringify({ order, hidden }))
    } catch {
      setLocalOnly(true)
    }
  }
  function move(index: number, delta: number) {
    const list = order.slice()
    list.splice(index + delta, 0, ...list.splice(index, 1))
    save(list, hidden)
  }
  const visible = order.filter((s) => !hidden.includes(s))
  const nodes = Children.toArray(children)
  const grids = [
    '',
    'grid-cols-1',
    'grid-cols-2',
    'sm:grid-cols-3',
    'grid-cols-2 xl:grid-cols-4',
    'grid-cols-2 xl:grid-cols-5 max-xl:[&>li:last-child]:col-span-2',
  ]
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="eyebrow">{title}</span>
        <Sheet>
          <SheetTrigger render={<Button size="sm" variant="ghost" className="min-h-11" />}>
            <SlidersHorizontal aria-hidden />
            Customize
          </SheetTrigger>
          <SheetContent className="w-full overflow-auto p-5 sm:max-w-md">
            <SheetTitle className="pr-10">Customize overview</SheetTitle>
            <SheetDescription>
              Choose which metrics to display and change their reading order. Keep at least one visible.
            </SheetDescription>
            {order.map((name, i) => (
              <div className="flex items-center gap-1 border-b border-line pb-3" key={name}>
                <label className="flex min-h-11 flex-1 items-center gap-3 wrap-anywhere font-medium">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0"
                    checked={!hidden.includes(name)}
                    disabled={visible.length === 1 && visible[0] === name}
                    onChange={(e) =>
                      save(order, e.target.checked ? hidden.filter((s) => s !== name) : [...hidden, name])
                    }
                  />
                  {name}
                </label>
                {[-1, 1].map((step) => (
                  <Button
                    className="size-11"
                    variant="outline"
                    key={step}
                    aria-label={'Move ' + name + (step === 1 ? ' down' : ' up')}
                    disabled={!order[i + step]}
                    onClick={() => move(i, step)}
                  >
                    {step === 1 ? <ArrowDown /> : <ArrowUp />}
                  </Button>
                ))}
              </div>
            ))}
            <p role="status" className="text-sm text-ink-muted">
              {localOnly ? 'Changes last until you leave this page.' : 'Saved on this device.'}
            </p>
            <Button variant="outline" onClick={() => save(labels, [])}>
              Reset layout
            </Button>
          </SheetContent>
        </Sheet>
      </div>
      <ul
        aria-label={title}
        className={
          'metric-strip grid gap-px overflow-hidden rounded-2xl border border-navy bg-[#474747] text-white ' +
          grids[visible.length]
        }
      >
        {visible.map((s) => nodes[labels.indexOf(s)])}
      </ul>
    </div>
  )
}
