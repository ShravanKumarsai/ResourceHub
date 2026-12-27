'use client'

import { useState } from 'react'
import Image from 'next/image'

const PLACEHOLDER = '/images/resource-placeholder.svg'

export function ResourceImage({
  src, alt, sizes, className, priority = false,
}: {
  src?: string | null
  alt: string
  sizes: string
  className?: string
  priority?: boolean
}) {
  const [failed, setFailed] = useState<string>()
  const url = src && failed !== src ? src : PLACEHOLDER

  return (
    <>
      {/* Keep the skeleton behind the image so slow hydration cannot hide a decoded photo. */}
      <span aria-hidden className="pointer-events-none absolute inset-0 bg-line motion-safe:animate-pulse motion-safe:[animation-iteration-count:2]" />
      <Image
        key={url}
        src={url}
        alt={url === PLACEHOLDER ? '' : alt}
        fill
        sizes={sizes}
        className={className ?? 'object-cover'}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        unoptimized={!url.startsWith('https://')}
        onError={() => setFailed(url)}
      />
    </>
  )
}
