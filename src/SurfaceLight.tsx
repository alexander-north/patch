import { Vector3, Box3 } from 'three'
import type { Solid } from './stock'
import { path, type projection } from './drawing'
type Props = { solids: Solid[]; hidden: string[]; camera: ReturnType<typeof projection>; level: number }

// Contact patches are projected in the support plane. Using the solid's
// own frame keeps a turned stand or clamp aligned with its shadow.
export function SurfaceLight({ solids, hidden, camera, level }: Props) {
  const paths: string[] = []
  for (const { id, object, faces } of solids) {
    if ((id === 'desk' && level !== 0) || hidden.includes(id)) continue
    const bounds = new Box3()
    for (const f of faces) for (const v of f.points) bounds.expandByPoint(new Vector3(...v))
    const { min } = bounds
    if (Math.abs(object.matrixWorld.elements[13] + min.y - level) > 0.01) continue
    // Follow the outline that touches the surface, which is convex but not always a box.
    const base = new Map<string, [number, number]>()
    for (const f of faces)
      for (const [x, y, z] of f.points) if (y - min.y < 0.01) base.set(x + ',' + z, [x, z])
    const center = bounds.getCenter(new Vector3())
    const angle = ([x, z]: [number, number]) => Math.atan2(z - center.z, x - center.x)
    paths.push(
      path(
        [...base.values()]
          .sort((a, b) => angle(a) - angle(b))
          .map(([x, z]) => {
            const p = new Vector3(x, min.y, z).applyMatrix4(object.matrixWorld)
            return camera.point([p.x + 7, level, p.z + 6])
          }),
      ) + 'Z',
    )
  }
  if (!paths.length) return null
  const shapes = paths.join('')
  return (
    <g
      pointerEvents="none"
      stroke="var(--shadow-ink, #423826)"
      fill="var(--shadow-ink, #423826)"
      strokeLinejoin="round"
      opacity=".15"
    >
      <path d={shapes} strokeWidth={camera.scale * 26} opacity=".25" />
      <path d={shapes} strokeWidth={camera.scale * 12} opacity=".45" />
      <path d={shapes} strokeWidth={camera.scale * 3} />
    </g>
  )
}
