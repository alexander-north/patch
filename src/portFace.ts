import type { Vec } from './model'

// As viewed from outside each face. For top and bottom the rear edge is up.
// Coordinates are distances from the visible left and lower edges.
export const faces = ['Back', 'Front', 'Left', 'Right', 'Top', 'Bottom'] as const
export type FaceName = (typeof faces)[number]
export function onFace(face: FaceName, [w, h, d]: Vec, u: number, v: number): Vec {
  switch (face) {
    case 'Back':
      return [w / 2 - u, v, -d / 2]
    case 'Front':
      return [u - w / 2, v, d / 2]
    case 'Right':
      return [w / 2, v, d / 2 - u]
    case 'Left':
      return [-w / 2, v, u - d / 2]
    case 'Top':
      return [u - w / 2, h, d / 2 - v]
    case 'Bottom':
      return [w / 2 - u, 0, d / 2 - v]
  }
}

export function facePosition(face: FaceName, [w, h, d]: Vec, [x, y, z]: Vec) {
  let width = w,
    height = h,
    u = x + w / 2,
    v = y,
    offset = 0
  switch (face) {
    case 'Back':
      u = w / 2 - x
      offset = z + d / 2
      break
    case 'Front':
      offset = z - d / 2
      break
    case 'Right':
      width = d
      u = d / 2 - z
      offset = x - w / 2
      break
    case 'Left':
      width = d
      u = d / 2 + z
      offset = x + w / 2
      break
    case 'Top':
      height = d
      v = d / 2 - z
      offset = y - h
      break
    case 'Bottom':
      height = d
      u = w / 2 - x
      v = d / 2 - z
      offset = y
      break
  }
  const inside =
    Math.abs(offset) < 0.001 && u >= -0.001 && v >= -0.001 && u <= width + 0.001 && v <= height + 0.001
  return { u, v, width, height, inside }
}
