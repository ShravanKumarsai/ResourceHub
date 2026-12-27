import { Button as ButtonPrimitive } from '@base-ui/react/button'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '@/lib/utils'

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent text-sm font-medium whitespace-nowrap transition-[scale,background-color,color,border-color,box-shadow] duration-150 ease-out motion-safe:active:scale-[0.975] outline-none select-none focus-visible:ring-2 focus-visible:ring-teal focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: 'bg-action text-ink font-semibold shadow-[inset_0_-1px_0_#9a39042b,0_1px_2px_#1717150d] hover:bg-action-hover',
        outline:
          'border-line bg-white text-navy hover:bg-canvas hover:border-ink-muted/60 aria-expanded:bg-canvas',
        secondary: 'bg-surface text-navy hover:bg-line',
        ghost: 'text-navy hover:bg-surface aria-expanded:bg-surface',
        destructive:
          'border-status-rejected/30 bg-white text-status-rejected hover:bg-status-rejected-bg',
        link: 'text-link underline-offset-4 hover:underline',
      },
      size: {
        default: 'min-h-11 gap-2 px-4',
        xs: 'h-7 gap-1 rounded-md px-2 text-xs',
        sm: 'min-h-11 sm:min-h-9 gap-1.5 px-3 text-[13px]',
        lg: 'h-11 gap-2 px-5',
        xl: 'h-12 gap-2 px-6 text-base',
        icon: 'size-11',
        'icon-sm': 'size-11 sm:size-9',
        'icon-xs': 'size-7 rounded-md',
        'icon-lg': 'size-11',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

function Button({
  className,
  variant = 'default',
  size = 'default',
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
