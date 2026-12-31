'use client'

import { MapPin, X } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'

export function CampusMap({ name, lat, lon }: { name: string; lat: number; lon: number }) {
  const [show, setShow] = useState(false)
  const params = new URLSearchParams({
    bbox: [Math.max(-180, lon - 0.04), Math.max(-90, lat - 0.025),
      Math.min(180, lon + 0.04), Math.min(90, lat + 0.025)].join(','),
    layer: 'mapnik', marker: [lat, lon].join(','),
  })
  return <div>
    <Button variant="outline" type="button" aria-expanded={show} onClick={() => setShow(!show)}>
      {show ? <X aria-hidden/> : <MapPin aria-hidden/>}
      {show ? 'Close map' : 'Load OpenStreetMap'}<span className="sr-only"> for {name}</span>
    </Button>
    {show && <iframe title={'Campus location · ' + name} referrerPolicy="no-referrer"
      className="mt-3 h-72 w-full rounded-xl border border-line" loading="lazy"
      src={'https://www.openstreetmap.org/export/embed.html?' + params} />}
  </div>
}
