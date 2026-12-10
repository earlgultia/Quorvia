import { useEffect, useRef, type ReactNode } from 'react'
import { cn } from '../../lib/utils'

type DialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  children: ReactNode
  className?: string
  closeOnBackdrop?: boolean
  ariaLabelledBy?: string
}

/** Native modal dialog with controlled state and browser-managed focus/keyboard behavior. */
export function Dialog({ open, onOpenChange, children, className, closeOnBackdrop = true, ariaLabelledBy }: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    else if (!open && dialog.open) dialog.close()
  }, [open])

  return <dialog
    ref={dialogRef}
    className={cn('ui-dialog', className)}
    aria-labelledby={ariaLabelledBy}
    onClose={() => onOpenChange(false)}
    onCancel={event => { if (!closeOnBackdrop) event.preventDefault(); else onOpenChange(false) }}
    onClick={event => { if (closeOnBackdrop && event.target === event.currentTarget) onOpenChange(false) }}
  >{children}</dialog>
}
