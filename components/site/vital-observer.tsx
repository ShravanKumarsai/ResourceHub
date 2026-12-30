'use client'

import dynamic from 'next/dynamic'
import { useEffect, useState } from 'react'

const MeasureVitals = dynamic(() => import('./measure-vitals'), { ssr: false })

// The measurement code is downloaded only in the tab where the test was started.
export function VitalObserver() {
  const [active, setActive] = useState(false)
  useEffect(() => {
    try { setActive(sessionStorage.getItem('rh-campus-vitals-v1') !== null) }
    catch { /* No storage, no test. */ }
  }, [])
  return active ? <MeasureVitals /> : null
}
