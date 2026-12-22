import fs from 'node:fs/promises'
import path from 'node:path'
import { ENERGY_DEFAULT, ENERGY_MAX, ENERGY_MIN, isValidEnergy } from './energy.js'

export const PERSONA_MAX_CHARS = 10000
export const SETTINGS_VERSION = 1

/** Every autonomous activity a switch can control, in UI order. */
export const ACTIVITY_IDS = Object.freeze([
  'watch-video',
  'read-dsh-chats',
  'view-photos',
  'journal',
  'contact-boss',
  'explore',
])

export const ACTIVITY_NAMES_ZH = Object.freeze({
  'watch-video': '看视频',
  'read-dsh-chats': '翻老大的 DSH 聊天记录',
  'view-photos': '翻图库照片',
  journal: '写随想 / 补记事本',
  'contact-boss': '主动找老大 / 分享',
  explore: '其它小探索',
})

const DEFAULT_ACTIVITY_VALUES = Object.freeze(Object.fromEntries(ACTIVITY_IDS.map((id) => [id, true])))
export const DEFAULT_ACTIVITIES = DEFAULT_ACTIVITY_VALUES
export const DEFAULT_SETTINGS = Object.freeze({
  version: SETTINGS_VERSION,
  personaPrompt: '',
  energy: ENERGY_DEFAULT,
  activities: DEFAULT_ACTIVITIES,
  updatedAt: 0,
})

export class SettingsValidationError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'SettingsValidationError'
    this.code = code
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function cloneSettings(settings) {
  return {
    version: SETTINGS_VERSION,
    personaPrompt: settings.personaPrompt,
    energy: settings.energy,
    activities: { ...settings.activities },
    updatedAt: settings.updatedAt,
  }
}

/**
 * Strictly merge a JSON settings patch over the current settings. Used for
 * the UI's POST; invalid input throws a SettingsValidationError with a code.
 */
export function mergeSettings(base, patch) {
  if (!isPlainObject(patch)) {
    throw new SettingsValidationError('settings-shape', '设置必须是一个 JSON 对象。')
  }
  const allowed = new Set(['personaPrompt', 'energy', 'activities'])
  for (const key of Object.keys(patch)) {
    if (!allowed.has(key)) {
      throw new SettingsValidationError('unknown-field', `没有这个设置项：${key}`)
    }
  }
  const next = cloneSettings(base)
  if (Object.hasOwn(patch, 'personaPrompt')) {
    if (typeof patch.personaPrompt !== 'string') {
      throw new SettingsValidationError('invalid-persona', '全局人格提示词必须是文字。')
    }
    const text = patch.personaPrompt.trim()
    if (text.length > PERSONA_MAX_CHARS) {
      throw new SettingsValidationError('invalid-persona', `全局人格提示词最多 ${PERSONA_MAX_CHARS} 个字符。`)
    }
    next.personaPrompt = text
  }
  if (Object.hasOwn(patch, 'energy')) {
    if (!isValidEnergy(patch.energy)) {
      throw new SettingsValidationError('invalid-energy', `精力值必须是 ${ENERGY_MIN} 到 ${ENERGY_MAX} 的整数。`)
    }
    next.energy = patch.energy
  }
  if (Object.hasOwn(patch, 'activities')) {
    if (!isPlainObject(patch.activities)) {
      throw new SettingsValidationError('invalid-activities', '活动开关必须是一个对象。')
    }
    for (const [id, value] of Object.entries(patch.activities)) {
      if (!ACTIVITY_IDS.includes(id)) {
        throw new SettingsValidationError('unknown-activity', `没有这个自主活动：${id}`)
      }
      if (typeof value !== 'boolean') {
        throw new SettingsValidationError('invalid-activity-value', `活动 ${id} 的开关必须是布尔值。`)
      }
      next.activities[id] = value
    }
  }
  return next
}

/** Tolerant parser for a settings file. Unknown/corrupt fields fall back to defaults. */
export function normalizeLoadedSettings(raw) {
  const input = isPlainObject(raw) ? raw : {}
  const personaPrompt = typeof input.personaPrompt === 'string'
    ? input.personaPrompt.trim().slice(0, PERSONA_MAX_CHARS)
    : ''
  const energy = isValidEnergy(input.energy) ? input.energy : ENERGY_DEFAULT
  const activities = { ...DEFAULT_ACTIVITIES }
  if (isPlainObject(input.activities)) {
    for (const id of ACTIVITY_IDS) {
      if (typeof input.activities[id] === 'boolean') activities[id] = input.activities[id]
    }
  }
  return {
    version: SETTINGS_VERSION,
    personaPrompt,
    energy,
    activities,
    updatedAt: Number.isFinite(input.updatedAt) ? input.updatedAt : 0,
  }
}

export class SettingsStore {
  constructor(filePath, { now = () => Date.now() } = {}) {
    this.filePath = filePath
    this.now = now
    this.settings = cloneSettings(DEFAULT_SETTINGS)
  }

  async init() {
    try {
      const parsed = JSON.parse(await fs.readFile(this.filePath, 'utf8'))
      this.settings = normalizeLoadedSettings(parsed)
      return { ok: true, missing: false, recovered: false }
    } catch (error) {
      if (error?.code === 'ENOENT') {
        this.settings = cloneSettings(DEFAULT_SETTINGS)
        return { ok: true, missing: true, recovered: false }
      }
      this.settings = cloneSettings(DEFAULT_SETTINGS)
      return { ok: false, missing: false, recovered: true, error: error instanceof Error ? error.message : String(error) }
    }
  }

  getSnapshot() {
    return cloneSettings(this.settings)
  }

  async savePatch(patch) {
    const next = mergeSettings(this.settings, patch)
    next.updatedAt = this.now()
    await fs.mkdir(path.dirname(this.filePath), { recursive: true })
    const tempPath = `${this.filePath}.${process.pid}.tmp`
    try {
      await fs.writeFile(tempPath, `${JSON.stringify(next, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
      await fs.rename(tempPath, this.filePath)
    } catch (error) {
      await fs.rm(tempPath, { force: true }).catch(() => {})
      throw error
    }
    this.settings = next
    return cloneSettings(next)
  }
}
