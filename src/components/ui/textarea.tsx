import { forwardRef, type TextareaHTMLAttributes } from 'react'
import { cn } from '../../lib/utils'

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => <textarea ref={ref} className={cn('flex min-h-20 w-full rounded-lg border border-[#e6d8de] bg-white px-3 py-2 text-sm text-[#402735] outline-none placeholder:text-[#a2939a] focus:border-[#9b526b] focus:ring-2 focus:ring-[#791f3d]/10 disabled:cursor-not-allowed disabled:opacity-50', className)} {...props} />)
Textarea.displayName = 'Textarea'
