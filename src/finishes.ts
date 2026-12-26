import type { Finish } from './model'
// Light and shaded top, edge band and end grain.
export const finishes: Record<Finish, [string, string, string, string]> = {
  Maple: ['#fffaf1', '#f4e9d6', '#e9dfcf', '#d7c8b2'],
  Oak: ['#f8e2be', '#e2bc89', '#dcb481', '#c19568'],
  Walnut: ['#c3997c', '#9c7055', '#93674d', '#80593f'],
  White: ['#ffffff', '#f5f6f5', '#e2e5e2', '#cad1cf'],
  Slate: ['#858e90', '#60696b', '#545d60', '#464f52'],
}
