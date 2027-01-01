'use client'

import { useEffect, useState } from 'react'

export function Countdown({ time, returning }: {time: string; returning: boolean}) {
  const [minutes, setMinutes] = useState<number>()
  useEffect(() => {
    const tick = () => setMinutes(Math.ceil((Date.parse(time) - Date.now()) / 60000))
    tick()
    const timer = setInterval(tick, 30000)
    return () => clearInterval(timer)
  }, [time])
  if (minutes == null || minutes > 1440) return null
  return <span className="text-sm font-semibold text-link">{minutes <= 0 ?
    returning ? 'Return due' : 'Session started' :
    (returning ? 'Return in ' : 'Starts in ') + (minutes >= 60 ? Math.floor(minutes/60) + 'h ' : '') + minutes%60 + 'm'}</span>
}
