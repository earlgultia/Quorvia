import { forwardRef, type InputHTMLAttributes } from 'react'
import { cn } from '../../lib/utils'
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => <input ref={ref} className={cn('flex h-10 w-full rounded-lg border border-[#e6d8de] bg-white px-3 py-2 text-sm text-[#402735] outline-none placeholder:text-[#a2939a] focus:border-[#9b526b] focus:ring-2 focus:ring-[#791f3d]/10 disabled:cursor-not-allowed disabled:opacity-50', className)} {...props} />)
Input.displayName = 'Input'
