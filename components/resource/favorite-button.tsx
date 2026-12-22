'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Bookmark, BookmarkCheck, LoaderCircle } from 'lucide-react'
import { toast } from 'sonner'
import { setResourceFavorite } from '@/app/favorites/actions'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export function FavoriteButton({
  resourceId,
  initialSaved: saved,
  compact = false,
}: {
  resourceId: string
  initialSaved: boolean
  compact?: boolean
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  function toggleFavorite() {
    startTransition(async () => {
      try {
        const result = await setResourceFavorite(resourceId, !saved)
        if (result.error) {
          toast.error(result.error)
        } else if (!result.authenticated) {
          router.push(`/login?resource=${encodeURIComponent(resourceId)}`)
        } else {
          toast.success(result.saved ? 'Saved to your resources' : 'Removed from saved resources')
        }
      } catch {
        toast.error('Could not update saved resources. Please try again.')
      }
    })
  }

  const label = saved ? 'Remove from saved resources' : 'Save resource'
  const Icon = pending ? LoaderCircle : saved ? BookmarkCheck : Bookmark
  return (
    <Button
      type="button"
      variant={saved ? 'secondary' : 'outline'}
      size={compact ? 'icon-sm' : 'sm'}
      aria-label={label}
      aria-pressed={saved}
      aria-busy={pending}
      title={label}
      disabled={pending}
      onClick={toggleFavorite}
      className={cn(
        compact && 'rounded-full border-transparent bg-card/95 shadow-sm',
        saved && 'bg-accent text-primary hover:bg-accent/90',
      )}
    >
      <Icon aria-hidden className={pending ? 'animate-spin' : 'motion-safe:animate-in motion-safe:zoom-in-50 motion-safe:duration-200'} />
      {!compact && <span>{saved ? 'Saved' : 'Save resource'}</span>}
    </Button>
  )
}
