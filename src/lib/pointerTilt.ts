export function applyPointerTilt(element: HTMLElement, event: PointerEvent, intensity = 4) {
  if (event.pointerType !== 'mouse' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const bounds = element.getBoundingClientRect()
  if (!bounds.width || !bounds.height) return
  const x = (event.clientX - bounds.left) / bounds.width * 2 - 1
  const y = (event.clientY - bounds.top) / bounds.height * 2 - 1
  const clamp = (value: number) => Math.max(-1, Math.min(1, value))
  element.style.setProperty('--tilt-x', `${clamp(-y) * intensity}deg`)
  element.style.setProperty('--tilt-y', `${clamp(x) * intensity}deg`)
}

export function resetPointerTilt(element: HTMLElement) {
  element.style.setProperty('--tilt-x', '0deg')
  element.style.setProperty('--tilt-y', '0deg')
}
