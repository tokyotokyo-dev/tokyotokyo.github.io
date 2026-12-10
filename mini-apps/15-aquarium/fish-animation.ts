import * as T from 'three'
import { SPECIES_CONFIG, type Fish } from './engine'
import type { SpeciesId } from './habitat'

type Joint = { bone: T.Bone; bind: T.Quaternion; up: T.Vector3; forward: T.Vector3; lateral: T.Vector3 }
const AXIAL = ['spine_01', 'spine_02', 'spine_03', 'tail_01', 'tail_02', 'caudal']

export class FishAnimation {
  readonly mouth = new T.Vector3()
  readonly joints = new Map<string, Joint>()
  private phase = 0
  constructor(private model: T.Group, readonly species: SpeciesId) {
    model.updateMatrixWorld(true)
    model.traverse(node => {
      if (!(node instanceof T.Bone)) return
      const inverse = node.getWorldQuaternion(new T.Quaternion()).invert()
      this.joints.set(node.name, {
        bone: node, bind: node.quaternion.clone(),
        up: new T.Vector3(0, 1, 0).applyQuaternion(inverse),
        forward: new T.Vector3(1, 0, 0).applyQuaternion(inverse),
        lateral: new T.Vector3(0, 0, 1).applyQuaternion(inverse),
      })
    })
    for (const name of ['root', 'spine_01', 'tail_01', 'caudal', 'pectoral_L', 'pectoral_R']) {
      if (!this.joints.has(name)) throw new Error(`${species}: missing fish joint ${name}`)
    }
  }
  private rotate(name: string, angle: number, axis: 'up' | 'forward' | 'lateral' = 'up') {
    const joint = this.joints.get(name)
    if (joint) joint.bone.quaternion.multiply(new T.Quaternion().setFromAxisAngle(joint[axis], angle))
  }
  reset() { this.phase = 0 }
  update(fish: Fish, dt: number, reduced: boolean) {
    const motion = fish as Fish & { speed?: number; angularVelocity?: number; mode?: string; behavior?: string }
    const speed = motion.speed ?? Math.hypot(fish.vx * .8, fish.vy * .48, fish.vz * .36)
    const species = SPECIES_CONFIG[this.species]
    const bodyLengths = speed / species.bodyLength
    const turn = Math.max(-2.5, Math.min(2.5, motion.angularVelocity ?? 0))
    const cruising = Math.min(1, bodyLengths / 1.8)
    const slower = this.species === 'gourami' ? .65 : this.species === 'cory' ? .8 : 1
    this.phase += dt * Math.PI * 2 * (1.6 + Math.min(4.2, bodyLengths * 1.7)) * slower
    const strength = (reduced ? .55 : 1) * (.35 + cruising * .65)
    for (const joint of this.joints.values()) joint.bone.quaternion.copy(joint.bind)
    AXIAL.forEach((name, index) => {
      const amplitude = [.012, .025, .045, .075, .12, .23][index]
      this.rotate(name, Math.sin(this.phase - index * .48 + fish.phase) * amplitude * strength - turn * [.003, .009, .017, .022, .018, .012][index])
    })
    const braking = 1 - Math.min(1, bodyLengths)
    for (const [name, side] of [['pectoral_L', 1], ['pectoral_R', -1]] as const) {
      this.rotate(name, side * (.08 + Math.sin(this.phase * .65 + side * .35) * (.14 + braking * .15) + turn * side * .065), 'forward')
    }
    this.rotate('dorsal', Math.sin(this.phase - .6) * .025 * strength)
    this.rotate('anal', Math.sin(this.phase - .9) * .024 * strength)
    const feeding = /feed|forag|eat|bite/.test(motion.mode ?? motion.behavior ?? '')
    this.rotate('jaw', feeding ? -Math.max(0, Math.sin(this.phase * 1.25)) * .10 : -.012, 'lateral')
    for (const [name, side] of [['feeler_L', 1], ['feeler_R', -1]] as const) this.rotate(name, Math.sin(this.phase * .35 + side) * .06, 'lateral')
    this.model.updateMatrixWorld(true)
    this.mouth.set(species.mouthOffset, 0, 0).applyMatrix4(this.model.matrixWorld)
  }
  telemetry() {
    return { species: this.species, skeleton: this.joints.get('root')!.bone.uuid, bones: this.joints.size, phase: this.phase, mouth: this.mouth.toArray(), caudal: this.joints.get('caudal')!.bone.quaternion.toArray() }
  }
}
