import type { KeyboardEvent, ReactNode } from 'react'
import { cn } from '../../lib/utils'

export type TabItem = { value: string; label: string; icon?: ReactNode }

type TabsProps = {
  value: string
  onValueChange: (value: string) => void
  items: TabItem[]
  ariaLabel: string
  className?: string
  children: ReactNode
}

export function Tabs({ value, onValueChange, items, ariaLabel, className, children }: TabsProps) {
  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const buttons = Array.from(event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [])
    if (!buttons.length) return
    const currentIndex = buttons.indexOf(event.currentTarget)
    const nextIndex = event.key === 'Home' ? 0
      : event.key === 'End' ? buttons.length - 1
        : (currentIndex + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length
    const nextButton = buttons[nextIndex]
    nextButton.focus()
    const nextValue = nextButton.dataset.value
    if (nextValue) onValueChange(nextValue)
  }

  return <>
    <div className={cn('ui-tabs-list', className)} role="tablist" aria-label={ariaLabel}>
      {items.map(item => <button
      key={item.value}
      type="button"
      role="tab"
      id={`class-tab-${item.value}`}
      aria-controls={`class-panel-${item.value}`}
      aria-selected={value === item.value}
      tabIndex={value === item.value ? 0 : -1}
      data-value={item.value}
      className={cn('ui-tab-trigger', value === item.value && 'active')}
      onClick={() => onValueChange(item.value)}
      onKeyDown={handleKeyDown}
      >{item.icon}<span>{item.label}</span></button>)}
    </div>
    <div className="ui-tab-panel" id={`class-panel-${value}`} role="tabpanel" aria-labelledby={`class-tab-${value}`} tabIndex={0}>{children}</div>
  </>
}
