import { forwardRef, type ButtonHTMLAttributes } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '../../lib/utils'

const buttonVariants = cva('inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9b526b] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 active:translate-y-px', {
  variants: {
    variant: { default: 'bg-[#791f3d] text-white shadow-sm hover:bg-[#641831]', secondary: 'bg-[#f7eaf0] text-[#791f3d] hover:bg-[#f0dce5]', outline: 'border border-[#e6d8de] bg-white text-[#533743] hover:border-[#c99baa] hover:bg-[#fcf7f9]', ghost: 'text-[#6d5b64] hover:bg-[#f8eff3] hover:text-[#791f3d]', destructive: 'bg-[#b4233e] text-white hover:bg-[#961b32]' },
    size: { default: 'h-10 px-4 py-2', sm: 'h-8 rounded-md px-3 text-xs', lg: 'h-11 px-6', icon: 'h-9 w-9' },
  }, defaultVariants: { variant: 'default', size: 'default' },
})
type Props = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>
export const Button = forwardRef<HTMLButtonElement, Props>(({ className, variant, size, ...props }, ref) => <button ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />)
Button.displayName = 'Button'
