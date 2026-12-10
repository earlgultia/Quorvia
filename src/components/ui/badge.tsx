import { forwardRef, type HTMLAttributes } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '../../lib/utils'

const badgeVariants = cva('inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold leading-5 transition-colors focus:outline-none focus:ring-2 focus:ring-[#9b526b] focus:ring-offset-2', {
  variants: {
    variant: {
      default: 'border-transparent bg-[#791f3d] text-white',
      secondary: 'border-transparent bg-[#f4edf0] text-[#624957]',
      destructive: 'border-transparent bg-[#faecee] text-[#a14455]',
      outline: 'border-[#e6d8de] bg-white text-[#624957]',
      success: 'border-transparent bg-[#eaf6f0] text-[#26734f]',
      warning: 'border-transparent bg-[#fbf2df] text-[#906119]',
    },
  },
  defaultVariants: { variant: 'default' },
})

type BadgeProps = HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>

export const Badge = forwardRef<HTMLSpanElement, BadgeProps>(({ className, variant, ...props }, ref) => <span ref={ref} className={cn(badgeVariants({ variant }), className)} {...props} />)
Badge.displayName = 'Badge'
