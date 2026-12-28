import { flushSync } from 'react-dom'

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Commit the edit before the next interaction. Animate the resulting layout,
// never a full-page snapshot (which can intercept the following pointer event).
// Workspace panes refit their projection on resize. Transforming the SVG as
// well would stretch the scene and move it away from its hit targets.
const moving = '.list-row, .desk-gallery article, .inspector details'
const active = new WeakMap<HTMLElement, Animation>()
export function motion(change: () => void) {
  if (reducedMotion() || !Element.prototype.animate) return change()
  const before = new Map<HTMLElement, DOMRect>()
  document.querySelectorAll<HTMLElement>(moving).forEach((el) => {
    const box = el.getBoundingClientRect()
    if (box.bottom >= 0 && box.top <= innerHeight) before.set(el, box)
  })
  flushSync(change)
  for (const [item, old] of before) {
    if (!item.isConnected) continue
    active.get(item)?.cancel()
    const box = item.getBoundingClientRect()
    const x = old.left - box.left,
      y = old.top - box.top
    if (!x && !y) continue
    const animation = item.animate([{ transform: `translate(${x}px,${y}px)` }, { transform: 'none' }], {
      duration: 280,
      easing: 'cubic-bezier(.32,.05,.18,1)',
    })
    active.set(item, animation)
    // Stop visual interpolation on direct manipulation so the rendered
    // coordinates match hit testing, even mid-transition.
    const stop = () => animation.cancel()
    item.addEventListener('pointerdown', stop, { capture: true, once: true })
    const clear = () => item.removeEventListener('pointerdown', stop, true)
    animation.onfinish = clear
    animation.oncancel = clear
  }
}
