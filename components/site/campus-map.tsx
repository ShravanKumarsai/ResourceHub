'use client'

import { useState } from 'react'
import type { Point } from '@/lib/resources/research'
import { RouteLink as Link } from '@/components/ui/route-link'
import { NativeSelect } from '@/components/ui/native-select'

export function CampusMap({ campuses }: { campuses: (Point & { name: string; id: string })[] }) {
  const [selected, setSelected] = useState('')
  const [span, setSpan] = useState(0.008)
  const point = campuses.find((c) => c.id === selected)
  if (!campuses.length) return null
  const bbox = point && [
    point.longitude - span,
    point.latitude - span,
    point.longitude + span,
    point.latitude + span,
  ]
  return (
    <details className="surface-panel p-4 text-sm">
      <summary className="cursor-pointer py-2 font-semibold">Campus map · {campuses.length} locations</summary>
      <label className="mt-2 block">
        Select a public campus pin to load a map from OpenStreetMap
        <NativeSelect
          className="mt-2 h-11 max-w-lg"
          value={selected}
          onChange={(event) => setSelected(event.target.value)}
        >
          <option value="">Choose a campus</option>
          {campuses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
      </label>
      {point && (
        <>
          <div className="my-3 flex flex-wrap gap-4 text-link underline">
            <Link href={'/universities/' + point.id}>See facilities at {point.name}</Link>
            <a
              rel="noreferrer"
              href={'https://www.openstreetmap.org/?mlat=' + point.latitude + '&mlon=' + point.longitude}
            >
              Open map in browser
            </a>
            <button type="button" onClick={() => setSpan(span < 0.01 ? 0.1 : 0.008)}>
              {span < 0.01 ? 'View city' : 'Zoom to campus'}
            </button>
          </div>
          <iframe
            title={point.name + ' on OpenStreetMap'}
            loading="lazy"
            className="h-80 w-full rounded-lg"
            sandbox="allow-scripts allow-popups"
            referrerPolicy="no-referrer"
            src={
              'https://www.openstreetmap.org/export/embed.html?bbox=' +
              bbox?.join(',') +
              '&layer=mapnik&marker=' +
              point.latitude +
              ',' +
              point.longitude
            }
          />
        </>
      )}
    </details>
  )
}
