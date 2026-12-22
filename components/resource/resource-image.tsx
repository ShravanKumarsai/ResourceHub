'use client'

import { useState } from 'react'
import Image from 'next/image'
import { cn } from '@/lib/utils'

const PLACEHOLDER = '/images/resource-placeholder.svg'

export function ResourceImage({
  src, alt, sizes, className,
}: {
  src?: string | null
  alt: string
  sizes: string
  className?: string
}) {
  const [failed, setFailed] = useState<string>()
  const [loaded, setLoaded] = useState<string>()
  const url = src && failed !== src ? src : PLACEHOLDER

  return (
    <>
      <Image
        key={url}
        src={url}
        alt={url === PLACEHOLDER ? '' : alt}
        fill
        sizes={sizes}
        className={className ?? 'object-cover'}
        unoptimized
        onError={() => {
          if (url === PLACEHOLDER) setLoaded(url)
          else setFailed(url)
        }}
        onLoad={() => setLoaded(url)}
      />
      <span
        aria-hidden
        className={cn(
          'bg-surface pointer-events-none absolute inset-0 transition-opacity duration-300',
          loaded === url ? 'opacity-0' : 'motion-safe:animate-pulse',
        )}
      />
    </>
  )
}
