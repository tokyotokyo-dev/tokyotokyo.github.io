export const TANK = { width: .8, height: .48, depth: .36, substrate: .032, surface: .445 } as const
export const SPECIES_IDS = ['neon', 'rasbora', 'gourami', 'cory'] as const
export type SpeciesId = typeof SPECIES_IDS[number]
export const STOCK: Record<SpeciesId, number> = { neon: 8, rasbora: 6, gourami: 2, cory: 4 }
export const HARD_SCAPE = [
  { x: -.19, y: .087, z: -.01, rx: .09, ry: .060, rz: .065 },
  { x: .20, y: .070, z: -.08, rx: .07, ry: .045, rz: .055 },
  { x: -.26, y: .055, z: -.09, rx: .05, ry: .030, rz: .040 },
] as const
export const WOOD_SEGMENTS = [
  { a: [-.12, .055, -.09], b: [-.04, .12, -.08], radius: .019 },
  { a: [-.04, .12, -.08], b: [.04, .19, -.095], radius: .015 },
  { a: [.04, .19, -.095], b: [.075, .27, -.10], radius: .010 },
  { a: [0, .17, -.095], b: [-.10, .22, -.08], radius: .012 },
] as const
export const worldPosition = (x: number, y: number, z: number) => ({ x: (x - .5) * TANK.width, y: (1 - y) * TANK.height, z: (z - .5) * TANK.depth })
