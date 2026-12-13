import { startTransition } from 'react'

// Keep controlled inputs, pointer movement and continuous zoom synchronous.
export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
export function motion(change: () => void) {
  if (reducedMotion()) change()
  else startTransition(change)
}
