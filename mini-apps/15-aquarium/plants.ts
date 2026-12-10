import * as T from 'three'

// Root-local metres, using the soil pivots carried by the loaded GLB.
const GROWTH: Record<string, [height: number, width: number, yaw: number, lean: number, x: number, z: number]> = {
  Plant_Crypt_BackLeft_Low: [.88, 1.08, -.8, -.06, .006, .008],
  Plant_Crypt_Foreground_Left: [.76, 1.16, .9, -.04, .004, -.004],
  Plant_Crypt_Foreground_Right: [1.06, .92, -1.1, .05, -.004, -.006],
  Plant_Crypt_Side_Left: [1.10, .88, .35, -.03, .006, .002],
  Plant_Crypt_Side_Right: [.82, 1.12, -1.6, .04, -.006, .004],
  Plant_StemBunch_BackCentre_01: [.84, .92, -.55, -.07, -.012, .025],
  Plant_StemBunch_BackLeft_Mid: [.93, .81, .65, .06, -.004, .035],
  Plant_StemBunch_BackRight_01: [1.06, .86, -.85, -.035, -.008, .027],
  Plant_StemBunch_BackRight_02: [.84, .79, .9, -.06, .012, .023],
  Plant_StemBunch_BackRight_Mid: [.70, 1.02, .38, .08, -.012, .039],
  Plant_Vallisneria_BackLeft: [.94, .87, -.18, .025, .006, .008],
}

const seedFor = (name: string) => [...name].reduce((seed, char) => Math.imul(seed ^ char.charCodeAt(0), 16777619) >>> 0, 2166136261)
const unit = (seed: number, index: number, channel: number) => {
  let value = seed ^ Math.imul(index + 1, 374761393) ^ Math.imul(channel + 1, 668265263)
  value = Math.imul(value ^ value >>> 13, 1274126177)
  return ((value ^ value >>> 16) >>> 0) / 4294967296
}

function components(geometry: T.BufferGeometry) {
  const count = geometry.getAttribute('position').count
  const parents = Int32Array.from({ length: count }, (_, i) => i)
  const find = (index: number): number => {
    while (parents[index] !== index) { parents[index] = parents[parents[index]]; index = parents[index] }
    return index
  }
  const index = geometry.index
  for (let i = 0; i < (index?.count ?? count); i += 3) {
    const a = find(index ? index.getX(i) : i)
    parents[find(index ? index.getX(i + 1) : i + 1)] = a
    parents[find(index ? index.getX(i + 2) : i + 2)] = a
  }
  const islands = new Map<number, number[]>()
  for (let i = 0; i < count; i++) {
    const key = find(i), island = islands.get(key)
    if (island) island.push(i); else islands.set(key, [i])
  }
  return [...islands.values()]
}

type Stem = { rings: T.Vector3[]; height: number; rootOffset: T.Vector3; spread: T.Vector3; bow: T.Vector3; basalBend: T.Vector3 }

function stemPoint(stem: Stem, t: number) {
  const offset = T.MathUtils.clamp(t, 0, 1) * (stem.rings.length - 1), index = Math.min(Math.floor(offset), stem.rings.length - 2)
  return stem.rings[index].clone().lerp(stem.rings[index + 1], offset - index)
}

function growStem(point: T.Vector3, stem: Stem, t: number) {
  point.y = stem.rings[0].y + (point.y - stem.rings[0].y) * stem.height
  return point.add(stem.rootOffset).addScaledVector(stem.spread, t * (.65 + t * .35))
    .addScaledVector(stem.bow, Math.sin(t * Math.PI)).addScaledVector(stem.basalBend, Math.sin(t * Math.PI * 2) * (1 - t))
}

function varyStems(root: T.Object3D, seed: number) {
  const stems: Stem[] = []
  root.traverse(node => {
    if (!(node instanceof T.Mesh) || Array.isArray(node.material) || node.material.name !== 'MAT_Aquarium_Driftwood') return
    const geometry = node.geometry.clone(), position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv')
    const islands = components(geometry)
    for (const [index, island] of islands.entries()) {
      // The tube's UV rings identify the original centreline in both GLB primitives.
      const rings = new Map<number, T.Vector3[]>()
      for (const vertex of island) {
        const key = Math.round(uv.getY(vertex) * 10000), ring = rings.get(key) ?? []
        ring.push(new T.Vector3().fromBufferAttribute(position, vertex)); rings.set(key, ring)
      }
      const centres = [...rings.entries()].sort((a, b) => b[0] - a[0]).map(([, ring]) => ring.reduce((sum, point) => sum.add(point), new T.Vector3()).divideScalar(ring.length))
      const rootAngle = unit(seed, 0, 10) * Math.PI * 2 + index * 2.399963
      const rootRadius = .008 + index * .005
      const stem: Stem = {
        rings: centres, height: .60 + unit(seed, index, 5) * .50,
        rootOffset: new T.Vector3(Math.cos(rootAngle) * rootRadius, 0, Math.sin(rootAngle) * rootRadius * .8),
        spread: new T.Vector3((index - (islands.length - 1) / 2) * .021 + (unit(seed, index, 6) - .5) * .044, 0, (unit(seed, index, 7) - .5) * .060),
        bow: new T.Vector3((unit(seed, index, 8) - .5) * .066, 0, (unit(seed, index, 9) - .5) * .042),
        basalBend: new T.Vector3(Math.cos(rootAngle + 1.2) * .026, 0, Math.sin(rootAngle + 1.2) * .018),
      }
      const height = centres.at(-1)!.y - centres[0].y
      for (const vertex of island) {
        const point = new T.Vector3().fromBufferAttribute(position, vertex), t = (point.y - centres[0].y) / height
        growStem(point, stem, T.MathUtils.clamp(t, 0, 1)); position.setXYZ(vertex, point.x, point.y, point.z)
      }
      stems.push(stem)
    }
    position.needsUpdate = true
    geometry.computeVertexNormals(); geometry.computeBoundingBox(); geometry.computeBoundingSphere(); node.geometry = geometry
  })
  return stems
}

export function varyPlant(root: T.Object3D) {
  const growth = GROWTH[root.name], seed = seedFor(root.name)
  if (growth) {
    const [height, width, yaw, lean, x, z] = growth
    root.scale.multiply(new T.Vector3(width, height, width))
    root.quaternion.multiply(new T.Quaternion().setFromEuler(new T.Euler(lean * .35, yaw, lean)))
    root.position.x += x; root.position.z += z
  }
  const stem = root.name.startsWith('Plant_StemBunch_')
  const crypt = root.name.startsWith('Plant_Crypt_')
  const ribbon = root.name.startsWith('Plant_Vallisneria_')
  const stems = stem ? varyStems(root, seed) : []
  let leaves = 0
  root.traverse(node => {
    if (!(node instanceof T.Mesh) || Array.isArray(node.material) || node.material.name !== 'MAT_Aquarium_AquaticLeaves') return
    const source = node.geometry
    // Every leaf is a connected island. Clone before touching arrays: GLTFLoader may share them.
    const geometry = source.clone(), position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv')
    if (!uv) { geometry.dispose(); return }
    const islands = components(geometry)
    for (const [index, island] of islands.entries()) {
      if (island.length < 100) continue // Attached petioles and moss keep their authored placement.
      const anchor = new T.Vector3()
      let baseV = -Infinity, tipV = Infinity, baseCount = 0
      for (const i of island) { baseV = Math.max(baseV, uv.getY(i)); tipV = Math.min(tipV, uv.getY(i)) }
      for (const i of island) if (Math.abs(uv.getY(i) - baseV) < 1e-5) { anchor.add(new T.Vector3().fromBufferAttribute(position, i)); baseCount++ }
      if (!baseCount || baseV - tipV < 1e-5) continue
      anchor.divideScalar(baseCount)
      const attachment = anchor.clone()
      if (stems.length) {
        const branch = stems[Math.floor(index * stems.length / islands.length)]
        const height = branch.rings.at(-1)!.y - branch.rings[0].y
        const t = (anchor.y - branch.rings[0].y) / height
        const shifted = T.MathUtils.clamp(t + (unit(seed, index, 4) - .5) * .13, .12, .92)
        attachment.add(stemPoint(branch, shifted).sub(stemPoint(branch, t)))
        growStem(attachment, branch, shifted)
      }
      const length = (stem ? .60 : .78) + unit(seed, index, 0) * (stem ? .56 : .32)
      const yaw = (unit(seed, index, 1) - .5) * (stem ? 2.1 : crypt ? .85 : .4)
      const pitch = (unit(seed, index, 2) - (stem ? .45 : .35)) * (stem ? 1.15 : .25)
      const horizontal = new T.Vector3()
      for (const i of island) if (uv.getY(i) < tipV + .01) horizontal.add(new T.Vector3().fromBufferAttribute(position, i).sub(anchor))
      horizontal.y = 0
      if (horizontal.lengthSq() < 1e-12) horizontal.set(1, 0, 0)
      horizontal.normalize()
      const axis = new T.Vector3(-horizontal.z, 0, horizontal.x)
      const turn = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), yaw)
      const tilt = new T.Quaternion().setFromAxisAngle(axis, pitch)
      const point = new T.Vector3(), changed = new T.Vector3()
      for (const i of island) {
        const t = (baseV - uv.getY(i)) / (baseV - tipV), weight = t * t * (3 - 2 * t)
        point.fromBufferAttribute(position, i).sub(anchor)
        changed.copy(point)
        if (stem) changed.multiplyScalar(length)
        else { changed.y *= length; changed.x *= .88 + length * .15; changed.z *= .88 + length * .15 }
        changed.applyQuaternion(tilt).applyQuaternion(turn)
        if (ribbon || crypt) changed.addScaledVector(horizontal, t * t * (ribbon ? .014 : .008))
        point.lerp(changed, weight).add(attachment)
        position.setXYZ(i, point.x, point.y, point.z)
      }
      leaves++
    }
    position.needsUpdate = true
    geometry.computeVertexNormals(); geometry.computeBoundingBox(); geometry.computeBoundingSphere()
    node.geometry = geometry
  })
  root.userData.growthVariation = { seed, leaves, rootScale: root.scale.toArray() }
}
