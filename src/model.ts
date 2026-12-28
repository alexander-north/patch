// Millimetres. Right-handed: +X right, +Y up, +Z toward front. Origins at bottom centre.
export type Vec = [number, number, number]
export type Kind =
  | 'arm'
  | 'monitor'
  | 'tower'
  | 'keyboard'
  | 'mouse'
  | 'hub'
  | 'dock'
  | 'laptop'
  | 'speaker'
  | 'strip'
  | 'tray'
  | 'outlet'
  | 'box'
export type Ratings = {
  sample?: true
  dataGbps?: number
  powerW?: number
  mode?: string
  refreshHz?: number
  depthBpc?: number
  compression?: string
  displayNote?: string
}
export type Port = {
  // Undefined keeps the stock template. Null explicitly removes that path.
  forwardsTo?: { port: string; hubStages?: number } | null
  id: string
  name: string
  connector: string
  role: 'in' | 'out' | 'both' | 'unknown'
  at: Vec
  ratings?: Ratings
}
export type Device = {
  id: string
  name: string
  kind: Kind
  size: Vec
  parent: string
  at: Vec
  ports: Port[]
  profile?: string
  sources?: string[]
  angle?: number
  /** Fixed local heading, separate from a moving swivel joint. */
  yaw?: number
  /** Base footprint and distance from the desktop to the bottom of a free display. */
  stand?: { width: number; depth: number; lift: number }
  pivot?: number
}
export type Anchor = {
  id: string
  name: string
  parent: string
  at: Vec
  /** Bézier offsets in the same local frame as at. */
  incoming?: Vec
  outgoing?: Vec
  free?: boolean
  /** Cubic index plus local parameter within the unsplit span. */
  split?: number
}
export type End = { device: string; port: string }
export type Cable = {
  bend?: 'elbow' | 'ellipse' | 'straight'
  sag?: number
  startHandle?: Vec
  endHandle?: Vec
  id: string
  name: string
  from: End
  to: End
  anchors: Anchor[]
  length: number | null
  slack: number
  ratings?: Ratings
  needs?: Ratings
}
export type Finish = 'Maple' | 'Oak' | 'Walnut' | 'White' | 'Slate'
export type Desk = {
  finish?: Finish
  legs?: { size: number; side: number; end: number }
  width: number
  depth: number
  thickness: number
  min: number
  max: number
  height: number
  angle: number
}
export type WorkspaceSettings = {
  layout: Layout
  focus: number | null
  views: View[]
  xray: boolean
  selected: string
  hidden?: string[]
}
export type Project = {
  workspace?: WorkspaceSettings
  version: 1
  name: string
  desk: Desk
  devices: Device[]
  cables: Cable[]
  diagram: Record<string, [number, number]>
}
export const cameraViews = [
  'Front',
  'Back',
  'Side',
  'Perspective',
  'RearPerspective',
  'Left',
  'Top',
] as const
export type View = (typeof cameraViews)[number]
export const viewLabels: Record<View, string> = {
  Front: 'Front',
  Back: 'Back',
  Side: 'Right side',
  Left: 'Left side',
  Top: 'Top-down',
  Perspective: 'Three-quarter',
  RearPerspective: 'Rear three-quarter',
}
export type Layout = 'single' | 'columns' | 'rows' | 'grid'
// desk origin is centre of top surface. floor origin directly below it. Parent 'desk', 'floor' or device ID.
// Primary arm rotates around local Y by desk.angle. Secondary arms can override it. Its children and anchors inherit rotation.
export type WorkspaceProps = {
  project: Project
  focus?: number | null
  hidden?: string[]
  animating?: boolean
  selected: string
  onSelect: (id: string) => void
  onChange: (project: Project, transient?: boolean) => void
  views: View[]
  layout: Layout
  xray: boolean
  onView: (index: number, view: View) => void
  onExpand: (index: number) => void
}
