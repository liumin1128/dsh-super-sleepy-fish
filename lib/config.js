import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** Default values for the plugin row's config object. */
export const DEFAULT_CONFIG = Object.freeze({
  fixedSleepStart: '01:00',
  fixedSleepEnd: '09:00',
  idleSleepDelayMinutes: 3,
  daytimeNapMinMinutes: 5,
  daytimeNapMaxMinutes: 120,
  tickIntervalSeconds: 10,
  maxActivityMinutes: 15,
  maxWakesPerHour: 6,
  retryAfterErrorMinutes: 15,
  proactiveMinIntervalMinutes: 20,
  proactiveMaxPerDay: 8,
  notebookPromptChars: 12000,
  notebookArchiveAtChars: 50000,
  notebookKeepChars: 30000,
  photoRoots: [],
  maxPhotoPick: 10,
  maxBilibiliResults: 5,
  bilibiliSearchTimeoutMs: 8000,
  bossAwayThresholdSeconds: 300,
  respectBossFocus: true,
  headlessChromePath: '',
  phoneDeliveryTimeoutSeconds: 120,
  qqbotPrefsPath: '',
  bossOpenId: '',
  phoneEnabled: true,
  commandsEnabled: true,
  modelProvider: '',
  model: '',
  agentPreset: 'super-sleepy-fish',
})

export function expandPath(value, home = os.homedir()) {
  const text = String(value ?? '').trim()
  if (text === '') return ''
  if (text === '~') return home
  if (text.startsWith('~/') || text.startsWith('~\\')) return path.join(home, text.slice(2))
  return path.resolve(text)
}

function numberValue(raw, key, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER, integer = false } = {}) {
  const value = raw[key] === undefined || raw[key] === null || raw[key] === '' ? fallback : Number(raw[key])
  if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
    throw new Error(`super-sleepy-fish: config.${key} must be ${integer ? 'an integer' : 'a number'} between ${min} and ${max}`)
  }
  return value
}

function boolValue(raw, key, fallback) {
  const value = raw[key]
  if (value === undefined || value === null) return fallback
  if (typeof value !== 'boolean') throw new Error(`super-sleepy-fish: config.${key} must be a boolean`)
  return value
}

function stringValue(raw, key, fallback = '') {
  const value = raw[key]
  if (value === undefined || value === null) return fallback
  if (typeof value !== 'string') throw new Error(`super-sleepy-fish: config.${key} must be a string`)
  return value
}

function parseClock(text, key) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/u.exec(text)
  if (match === null) {
    throw new Error(`super-sleepy-fish: config.${key} must use 24-hour HH:MM (for example 01:00)`)
  }
  return Number(match[1]) * 60 + Number(match[2])
}

/**
 * Validate and normalize the row config into the units used by the life engine.
 * All path config values support a leading "~/" and resolve against the current user's home.
 */
export function normalizeConfig(raw = {}, env = process.env) {
  const input = raw && typeof raw === 'object' ? raw : {}
  const home = os.homedir()
  const dshHome = expandPath(env.DSH_HOME || '~/.dsh', home)
  const dataDir = expandPath(stringValue(input, 'dataDir') || path.join(dshHome, 'super-sleepy-fish'), home)
  const workspaceDir = expandPath(stringValue(input, 'workspaceDir') || path.join(dataDir, 'workspace'), home)

  const timezoneRaw = stringValue(input, 'timezone').trim()
  const timezone = timezoneRaw || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(0)
  } catch {
    throw new Error(`super-sleepy-fish: config.timezone "${timezone}" is not a valid IANA time zone`)
  }

  const fixedSleepStart = stringValue(input, 'fixedSleepStart', DEFAULT_CONFIG.fixedSleepStart)
  const fixedSleepEnd = stringValue(input, 'fixedSleepEnd', DEFAULT_CONFIG.fixedSleepEnd)
  const fixedSleepStartMinutes = parseClock(fixedSleepStart, 'fixedSleepStart')
  const fixedSleepEndMinutes = parseClock(fixedSleepEnd, 'fixedSleepEnd')
  if (fixedSleepStartMinutes === fixedSleepEndMinutes) {
    throw new Error('super-sleepy-fish: fixedSleepStart and fixedSleepEnd must differ')
  }

  const idleSleepDelayMinutes = numberValue(input, 'idleSleepDelayMinutes', DEFAULT_CONFIG.idleSleepDelayMinutes, { min: 0, max: 24 * 60 })
  const daytimeNapMinMinutes = numberValue(input, 'daytimeNapMinMinutes', DEFAULT_CONFIG.daytimeNapMinMinutes, { min: 1, max: 24 * 60 })
  const daytimeNapMaxMinutes = numberValue(input, 'daytimeNapMaxMinutes', DEFAULT_CONFIG.daytimeNapMaxMinutes, { min: daytimeNapMinMinutes, max: 24 * 60 })
  const tickIntervalSeconds = numberValue(input, 'tickIntervalSeconds', DEFAULT_CONFIG.tickIntervalSeconds, { min: 1, max: 3600 })
  const maxActivityMinutes = numberValue(input, 'maxActivityMinutes', DEFAULT_CONFIG.maxActivityMinutes, { min: 1, max: 24 * 60 })
  const maxWakesPerHour = numberValue(input, 'maxWakesPerHour', DEFAULT_CONFIG.maxWakesPerHour, { min: 1, max: 24 * 60, integer: true })
  const retryAfterErrorMinutes = numberValue(input, 'retryAfterErrorMinutes', DEFAULT_CONFIG.retryAfterErrorMinutes, { min: 1, max: 24 * 60 })
  const proactiveMinIntervalMinutes = numberValue(input, 'proactiveMinIntervalMinutes', DEFAULT_CONFIG.proactiveMinIntervalMinutes, { min: 0, max: 7 * 24 * 60 })
  const proactiveMaxPerDay = numberValue(input, 'proactiveMaxPerDay', DEFAULT_CONFIG.proactiveMaxPerDay, { min: 1, max: 1000, integer: true })
  const notebookPromptChars = numberValue(input, 'notebookPromptChars', DEFAULT_CONFIG.notebookPromptChars, { min: 1000, max: 1000000, integer: true })
  const notebookArchiveAtChars = numberValue(input, 'notebookArchiveAtChars', DEFAULT_CONFIG.notebookArchiveAtChars, { min: 2000, max: 10000000, integer: true })
  const notebookKeepChars = numberValue(input, 'notebookKeepChars', DEFAULT_CONFIG.notebookKeepChars, { min: 1000, max: 10000000, integer: true })
  if (notebookKeepChars >= notebookArchiveAtChars) {
    throw new Error('super-sleepy-fish: config.notebookKeepChars must be smaller than config.notebookArchiveAtChars')
  }
  const maxPhotoPick = numberValue(input, 'maxPhotoPick', DEFAULT_CONFIG.maxPhotoPick, { min: 1, max: 50, integer: true })
  const maxBilibiliResults = numberValue(input, 'maxBilibiliResults', DEFAULT_CONFIG.maxBilibiliResults, { min: 1, max: 20, integer: true })
  const bilibiliSearchTimeoutMs = numberValue(input, 'bilibiliSearchTimeoutMs', DEFAULT_CONFIG.bilibiliSearchTimeoutMs, { min: 1000, max: 60000, integer: true })
  const bossAwayThresholdSeconds = numberValue(input, 'bossAwayThresholdSeconds', DEFAULT_CONFIG.bossAwayThresholdSeconds, { min: 30, max: 86400, integer: true })
  const phoneDeliveryTimeoutSeconds = numberValue(input, 'phoneDeliveryTimeoutSeconds', DEFAULT_CONFIG.phoneDeliveryTimeoutSeconds, { min: 5, max: 600, integer: true })

  let photoRoots
  if (Array.isArray(input.photoRoots)) {
    photoRoots = input.photoRoots
      .filter((entry) => typeof entry === 'string' && entry.trim() !== '')
      .map((entry) => expandPath(entry, home))
  } else if (input.photoRoots !== undefined && input.photoRoots !== null) {
    throw new Error('super-sleepy-fish: config.photoRoots must be an array of paths')
  } else {
    photoRoots = []
  }
  if (photoRoots.length === 0) {
    const photosOriginals = path.join(home, 'Pictures', 'Photos Library.photoslibrary', 'originals')
    photoRoots = [fs.existsSync(photosOriginals) ? photosOriginals : path.join(home, 'Pictures')]
  }

  const qqbotPrefsPath = expandPath(stringValue(input, 'qqbotPrefsPath') || '~/.dsh-qqbot/model-prefs.json', home)
  const modelProvider = stringValue(input, 'modelProvider').trim()
  const model = stringValue(input, 'model').trim()
  if ((modelProvider === '') !== (model === '')) {
    throw new Error('super-sleepy-fish: set config.modelProvider and config.model together, or leave both empty to use DSH default model')
  }

  return Object.freeze({
    dataDir,
    workspaceDir,
    timezone,
    fixedSleepStart,
    fixedSleepEnd,
    fixedSleepStartMinutes,
    fixedSleepEndMinutes,
    idleSleepDelayMs: Math.round(idleSleepDelayMinutes * 60000),
    daytimeNapMinMs: Math.round(daytimeNapMinMinutes * 60000),
    daytimeNapMaxMs: Math.round(daytimeNapMaxMinutes * 60000),
    tickIntervalMs: tickIntervalSeconds * 1000,
    maxActivityMs: Math.round(maxActivityMinutes * 60000),
    maxWakesPerHour,
    retryAfterErrorMs: Math.round(retryAfterErrorMinutes * 60000),
    proactiveMinIntervalMs: Math.round(proactiveMinIntervalMinutes * 60000),
    proactiveMaxPerDay,
    notebookPromptChars,
    notebookArchiveAtChars,
    notebookKeepChars,
    photoRoots: Object.freeze(photoRoots),
    maxPhotoPick,
    maxBilibiliResults,
    bilibiliSearchTimeoutMs,
    bossAwayThresholdSeconds,
    respectBossFocus: boolValue(input, 'respectBossFocus', DEFAULT_CONFIG.respectBossFocus),
    headlessChromePath: expandPath(stringValue(input, 'headlessChromePath'), home),
    phoneDeliveryTimeoutMs: phoneDeliveryTimeoutSeconds * 1000,
    qqbotPrefsPath,
    bossOpenId: stringValue(input, 'bossOpenId').trim(),
    phoneEnabled: boolValue(input, 'phoneEnabled', DEFAULT_CONFIG.phoneEnabled),
    commandsEnabled: boolValue(input, 'commandsEnabled', DEFAULT_CONFIG.commandsEnabled),
    modelProvider,
    model,
    agentPreset: stringValue(input, 'agentPreset', DEFAULT_CONFIG.agentPreset).trim() || DEFAULT_CONFIG.agentPreset,
  })
}
