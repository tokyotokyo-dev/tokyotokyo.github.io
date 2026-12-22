import type { Build, Pair } from './types'

export type CareerStageProgress = {
  id: string; title: Pair; description: Pair; hint: Pair; action: Pair
  target: 'scene' | 'engines' | 'build' | 'tuning' | 'dyno' | 'career' | 'garage' | 'shop'
  reward: number; progress: number; status: 'locked' | 'active' | 'ready' | 'claimed'
}

export type CareerProgress = {
  stages: CareerStageProgress[]
  current: CareerStageProgress | null
  completed: boolean
  completedCount: number
  total: number
}

export type CareerDynoEvidence = { engineId: string; build: Build; hp: number }
export type CareerRunEvidence = { engineId: string; build: Build; kind: '0-100'; value: number }
export type CareerSave = {
  version: 1
  claimed: string[]
  started: boolean
  throttleSeconds: number
  shifted: boolean
  braked: boolean
  baseline: CareerDynoEvidence | null
  upgradeGain: number
  tuned: boolean
  improved: CareerDynoEvidence | null
  trial: CareerRunEvidence | null
  savedBuildId: string | null
}
