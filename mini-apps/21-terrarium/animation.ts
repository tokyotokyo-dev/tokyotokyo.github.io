import * as T from 'three'
import type { Terrarium } from './engine'
import { clamp, smooth } from './navigation'

type Bind = { bone: T.Bone; position: T.Vector3; rotation: T.Quaternion }
type Foot = {
  name: string; upper: T.Bone; lower: T.Bone; foot: T.Bone; side: number; front: boolean
  home: T.Vector3; pole: T.Vector3; rotation: T.Quaternion; upperLength: number; lowerLength: number
  anchor: T.Vector3; from: T.Vector3; target: T.Vector3; current: T.Vector3
  anchorRotation: T.Quaternion; fromRotation: T.Quaternion; targetRotation: T.Quaternion
  swing: number; duration: number; previous: T.Vector3; wasPlanted: boolean; reach: number; maxReachError: number
}
const UP = new T.Vector3(0, 1, 0)
const quintic = (t: number) => t * t * t * (10 + t * (-15 + t * 6))
const bonePosition = (bone: T.Object3D) => bone.getWorldPosition(new T.Vector3())

export class GeckoAnimation {
  readonly bones = new Map<string, T.Bone>()
  readonly feet: Foot[] = []
  readonly mouth = new T.Vector3()
  stepCount = 0
  maxStanceSlip = 0
  private bind: Bind[] = []
  private lastTime = -1
  private lastStepAt = -1
  private nextFoot = 0
  private travelPhase = 0
  private walkWeight = 0
  private tailTurn = Array<number>(8).fill(0)
  private rootRotation = new T.Quaternion()
  private muzzleInHead = new T.Vector3()
  constructor(private model: T.Group) {
    model.updateMatrixWorld(true)
    model.traverse(node => {
      if (!(node instanceof T.Bone)) return
      this.bones.set(node.name, node); this.bind.push({ bone: node, position: node.position.clone(), rotation: node.quaternion.clone() })
    })
    for (const name of ['root', 'spine', 'chest', 'neck', 'head', 'jaw', 'tail_01']) if (!this.bones.has(name)) throw new Error(`Gecko rig is missing ${name}`)
    this.muzzleInHead.copy(this.bones.get('head')!.worldToLocal(new T.Vector3(.068, .006, 0)))
    for (const name of ['L_hind', 'L_front', 'R_hind', 'R_front']) {
      const upper = this.bones.get(`${name}_upper`)!, lower = this.bones.get(`${name}_lower`)!, foot = this.bones.get(`${name}_foot`)!
      if (!upper || !lower || !foot) throw new Error(`Gecko rig is missing the ${name} chain`)
      const hip = bonePosition(upper), knee = bonePosition(lower), ankle = bonePosition(foot), axis = ankle.clone().sub(hip).normalize()
      const pole = knee.clone().sub(hip).addScaledVector(axis, -knee.clone().sub(hip).dot(axis)).normalize()
      const rotation = foot.getWorldQuaternion(new T.Quaternion())
      this.feet.push({ name, upper, lower, foot, side: name.startsWith('L') ? -1 : 1, front: name.endsWith('front'),
        home: ankle.clone(), pole, rotation, upperLength: hip.distanceTo(knee), lowerLength: knee.distanceTo(ankle),
        anchor: ankle.clone(), from: ankle.clone(), target: ankle.clone(), current: ankle.clone(),
        anchorRotation: rotation.clone(), fromRotation: rotation.clone(), targetRotation: rotation.clone(),
        swing: -1, duration: .26, previous: ankle.clone(), wasPlanted: true, reach: legReach(hip.distanceTo(knee), knee.distanceTo(ankle)), maxReachError: 0 })
    }
  }
  private resetPose() { for (const rest of this.bind) { rest.bone.position.copy(rest.position); rest.bone.quaternion.copy(rest.rotation) } this.model.updateMatrixWorld(true) }
  private worldRotation(bone: T.Bone, rotation: T.Quaternion) {
    const parent = bone.parent!.getWorldQuaternion(new T.Quaternion()).invert()
    bone.quaternion.copy(parent.multiply(rotation)); bone.updateMatrixWorld(true)
  }
  private rotate(name: string, axis: T.Vector3, angle: number) {
    const bone = this.bones.get(name)
    if (!bone || Math.abs(angle) < 1e-8) return
    const rotation = bone.getWorldQuaternion(new T.Quaternion()).premultiply(new T.Quaternion().setFromAxisAngle(axis, angle))
    this.worldRotation(bone, rotation)
  }
  private aim(bone: T.Bone, from: T.Vector3, to: T.Vector3) {
    if (from.lengthSq() < 1e-12 || to.lengthSq() < 1e-12) return
    const delta = new T.Quaternion().setFromUnitVectors(from.normalize(), to.normalize())
    this.worldRotation(bone, bone.getWorldQuaternion(new T.Quaternion()).premultiply(delta))
  }
  private solve(leg: Foot) {
    const hip = bonePosition(leg.upper), target = this.reachableTarget(leg, leg.current, hip), direction = target.clone().sub(hip)
    leg.current.copy(target)
    const distance = clamp(direction.length(), Math.abs(leg.upperLength - leg.lowerLength) + .00001, leg.upperLength + leg.lowerLength - .00001)
    direction.normalize()
    const along = (leg.upperLength ** 2 - leg.lowerLength ** 2 + distance ** 2) / (2 * distance)
    const height = Math.sqrt(Math.max(0, leg.upperLength ** 2 - along ** 2))
    const pole = leg.pole.clone().applyQuaternion(this.rootRotation)
    pole.addScaledVector(direction, -pole.dot(direction)).normalize()
    const knee = hip.clone().addScaledVector(direction, along).addScaledVector(pole, height)
    this.aim(leg.upper, bonePosition(leg.lower).sub(hip), knee.clone().sub(hip))
    const actualKnee = bonePosition(leg.lower)
    this.aim(leg.lower, bonePosition(leg.foot).sub(actualKnee), target.clone().sub(actualKnee))
    const rotation = leg.swing >= 0 ? leg.fromRotation.clone().slerp(leg.targetRotation, smooth(leg.swing)) : leg.anchorRotation.clone()
    if (leg.swing >= 0) {
      const across = new T.Vector3(0, 0, 1).applyQuaternion(this.rootRotation)
      rotation.premultiply(new T.Quaternion().setFromAxisAngle(across, Math.sin(Math.PI * leg.swing) * .13))
    }
    this.worldRotation(leg.foot, rotation)
    const actual = bonePosition(leg.foot)
    leg.maxReachError = Math.max(0, actual.distanceTo(hip) - leg.reach)
    if (leg.wasPlanted && leg.swing < 0) this.maxStanceSlip = Math.max(this.maxStanceSlip, actual.distanceTo(leg.previous))
    leg.previous.copy(actual); leg.wasPlanted = leg.swing < 0
  }
  private reachableTarget(leg: Foot, target: T.Vector3, hip: T.Vector3) {
    const delta = target.clone().sub(hip), distance = delta.length(), min = Math.abs(leg.upperLength - leg.lowerLength) + .00001, max = leg.reach
    if (distance < 1e-8) return hip.clone().add(new T.Vector3(max, 0, 0))
    return hip.clone().addScaledVector(delta, clamp(distance, min, max) / distance)
  }
  update(state: Terrarium, reduced: boolean) {
    const reset = this.lastTime < 0 || state.time < this.lastTime
    const dt = reset ? 0 : Math.min(.25, Math.max(0, state.time - this.lastTime))
    if (!reset && !dt) return
    this.lastTime = state.time; this.resetPose(); this.rootRotation.setFromAxisAngle(UP, state.heading)
    if (reset) {
      this.walkWeight = 0; this.travelPhase = 0; this.stepCount = 0; this.maxStanceSlip = 0; this.lastStepAt = state.time; this.nextFoot = 0; this.tailTurn.fill(0)
      for (const leg of this.feet) {
        leg.anchor.copy(leg.home).applyMatrix4(this.model.matrixWorld); leg.current.copy(leg.anchor); leg.from.copy(leg.anchor); leg.target.copy(leg.anchor); leg.maxReachError = 0
        leg.anchorRotation.copy(this.rootRotation).multiply(leg.rotation); leg.previous.copy(leg.anchor); leg.swing = -1; leg.wasPlanted = false
      }
    }
    const travelling = Math.abs(state.speed) > .0008 || Math.abs(state.angularVelocity) > .06
    this.walkWeight += ((travelling ? 1 : 0) - this.walkWeight) * (1 - Math.exp(-dt * 7))
    this.travelPhase += (Math.abs(state.speed) + Math.abs(state.angularVelocity) * .026) * dt / .024 * Math.PI * 2
    const phase = this.travelPhase, walk = this.walkWeight * (reduced ? .55 : 1), breath = Math.sin(state.time * 2.1)
    const across = new T.Vector3(Math.sin(state.heading), 0, Math.cos(state.heading))
    const forward = new T.Vector3(Math.cos(state.heading), 0, -Math.sin(state.heading)).multiplyScalar(state.speed < 0 ? -1 : 1)
    const crouch = state.behavior === 'crouch' ? smooth(state.phaseAge / .38) : state.behavior === 'strike' ? 1 - smooth(state.phaseAge / .16) : 0
    const swallow = state.behavior === 'swallow' ? Math.sin(Math.min(1, state.phaseAge / 1.65) * Math.PI) : 0
    const root = this.bones.get('root')!, rootParent = root.parent!.getWorldQuaternion(new T.Quaternion()).invert()
    const shift = across.clone().multiplyScalar(Math.sin(phase) * .0007 * walk)
    shift.y = .00015 + breath * .00018 - .0011 * crouch + Math.sin(phase * 2) * .0002 * walk
    root.position.add(shift.applyQuaternion(rootParent)); root.updateMatrixWorld(true)
    this.rotate('spine', UP, Math.sin(phase) * .047 * walk)
    this.rotate('chest', UP, -Math.sin(phase - .35) * .043 * walk)
    this.rotate('chest', forward, Math.sin(phase) * .018 * walk)
    this.rotate('neck', UP, state.lookYaw * .52 - state.angularVelocity * .045)
    this.rotate('head', UP, state.lookYaw * .48 - Math.sin(phase) * .013 * walk)
    this.rotate('neck', across, .025 + .025 * breath - .045 * crouch + .065 * swallow)
    this.rotate('head', across, -.012 - .025 * crouch + .026 * swallow)
    const opening = state.behavior === 'crouch' ? smooth((state.phaseAge - .36) / .18) * .11 : state.behavior === 'strike' ? .11 * (1 - smooth((state.phaseAge - .1) / .11)) : state.behavior === 'swallow' ? Math.max(0, Math.sin(state.phaseAge * 12)) * .028 * (1 - state.phaseAge / 1.65) : 0
    this.rotate('jaw', across, -opening)
    for (let i = 0; i < 8; i++) {
      const target = i === 0 ? -state.angularVelocity * .08 : this.tailTurn[i - 1]
      this.tailTurn[i] += (target - this.tailTurn[i]) * (1 - Math.exp(-dt * (9 - i * .7)))
      this.rotate(`tail_${String(i + 1).padStart(2, '0')}`, UP, this.tailTurn[i] + Math.sin(phase - i * .48) * .021 * walk)
    }
    const active = this.feet.filter(leg => leg.swing >= 0)
    const planted = this.feet.length - active.length
    const homeFor = (leg: Foot) => leg.home.clone().applyMatrix4(this.model.matrixWorld)
    const errorFor = (leg: Foot, home: T.Vector3) => Math.hypot(home.x - leg.anchor.x, home.z - leg.anchor.z)
    const steppingAllowed = state.behavior !== 'notice'
    const candidates = this.feet.map((leg, index) => ({ leg, index, home: homeFor(leg), error: errorFor(leg, homeFor(leg)), extension: bonePosition(leg.upper).distanceTo(leg.anchor) / leg.reach }))
      .filter(candidate => candidate.leg.swing < 0 && (candidate.error > (travelling ? .0038 : .0045) || candidate.extension > .86))
      .sort((a, b) => (b.extension > .86 ? b.extension * .1 : b.error) - (a.extension > .86 ? a.extension * .1 : a.error))
    // A planted foot is never asked to reach outside its two-bone envelope.
    // Rotation creates the same error as translation, so it is a step trigger
    // even while speed is zero. Keep two other feet down before lifting one.
    if (steppingAllowed && state.time - this.lastStepAt > .075 && planted >= 2 && active.length < 2 && candidates.length) {
      const preferred = candidates[0].extension > .86 ? candidates[0] : candidates.find(candidate => !active.some(other => other.side === candidate.leg.side || other.front === candidate.leg.front)) ?? candidates[0]
      const { leg, index, home } = preferred
      leg.from.copy(leg.current); leg.target.copy(home).addScaledVector(forward, travelling ? .0025 + Math.abs(state.speed) * .12 : 0)
      if (Math.abs(state.angularVelocity) > .04) {
        const anticipated = leg.home.clone().applyAxisAngle(UP, state.heading + state.angularVelocity * .16)
        leg.target.x = state.x + anticipated.x; leg.target.z = state.z + anticipated.z
      }
      leg.target.y = leg.home.y
      leg.target.copy(this.reachableTarget(leg, leg.target, bonePosition(leg.upper)))
      leg.fromRotation.copy(leg.anchorRotation); leg.targetRotation.copy(this.rootRotation).multiply(leg.rotation)
      leg.swing = 0; leg.duration = clamp(.24 - Math.abs(state.speed) * 2 - Math.abs(state.angularVelocity) * .035, .16, .24)
      this.nextFoot = (index + 1) % this.feet.length; this.lastStepAt = state.time; this.stepCount++
    }
    for (const leg of this.feet) {
      if (leg.swing >= 0) {
        leg.swing = Math.min(1, leg.swing + dt / leg.duration)
        leg.current.lerpVectors(leg.from, leg.target, quintic(leg.swing))
        leg.current.y += Math.sin(Math.PI * leg.swing) ** 1.5 * (reduced ? .002 : .0038)
        if (leg.swing >= 1) { leg.anchor.copy(leg.target); leg.anchorRotation.copy(leg.targetRotation); leg.current.copy(leg.anchor); leg.swing = -1; leg.wasPlanted = false }
      } else leg.current.copy(leg.anchor)
      this.solve(leg)
    }
    const head = this.bones.get('head')!
    this.mouth.copy(head.localToWorld(this.muzzleInHead.clone()))
  }
  telemetry() {
    return { bones: this.bones.size, stepCount: this.stepCount, maxStanceSlip: this.maxStanceSlip,
      feet: this.feet.map(leg => ({ name: leg.name, planted: leg.swing < 0, phase: leg.swing, position: bonePosition(leg.foot).toArray(), anchor: leg.current.toArray(), error: bonePosition(leg.foot).distanceTo(leg.current), maxReachError: leg.maxReachError })) }
  }
}

function legReach(upper: number, lower: number) { return upper + lower - .0002 }
