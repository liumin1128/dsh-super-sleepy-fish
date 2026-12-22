export const ENERGY_MIN = 0
export const ENERGY_MAX = 100
export const ENERGY_DEFAULT = 30

/** A valid energy value is an integer from 0 to 100 inclusive. */
export function isValidEnergy(value) {
  return Number.isInteger(value) && value >= ENERGY_MIN && value <= ENERGY_MAX
}

export function energyOrDefault(value) {
  return isValidEnergy(value) ? value : ENERGY_DEFAULT
}

/**
 * Energy 30 is the balanced default and leaves the configured timings exactly
 * as they are. Higher energy lengthens awake time and shortens natural naps;
 * lower energy does the opposite. Energy 0 means no autonomous wake-ups.
 */
export function effectiveChatIdleDelayMs(config, energy) {
  const value = energyOrDefault(energy)
  if (value === 0) return 0
  return Math.max(1000, Math.round(config.idleSleepDelayMs * (value / ENERGY_DEFAULT)))
}

export function effectiveMaxActivityMs(config, energy) {
  const value = energyOrDefault(energy)
  if (value === 0) return 0
  return Math.max(60_000, Math.round(config.maxActivityMs * (value / ENERGY_DEFAULT)))
}

export function effectiveMaxWakesPerHour(config, energy) {
  const value = energyOrDefault(energy)
  if (value === 0) return 0
  return Math.max(1, Math.round(config.maxWakesPerHour * (value / ENERGY_DEFAULT)))
}

export function effectiveNapRangeMs(config, energy) {
  const value = energyOrDefault(energy)
  const factor = value === 0
    ? 3
    : value < ENERGY_DEFAULT
      ? Math.min(3, ENERGY_DEFAULT / Math.max(value, 1))
      : Math.max(0.3, ENERGY_DEFAULT / value)
  const minMs = Math.max(60_000, Math.round(config.daytimeNapMinMs * factor))
  const maxMs = Math.max(minMs, Math.round(config.daytimeNapMaxMs * factor))
  return { minMs, maxMs }
}

export function describeEnergyEffects(config, energy) {
  const value = energyOrDefault(energy)
  const nap = effectiveNapRangeMs(config, value)
  return {
    energy: value,
    chatIdleSeconds: Math.round(effectiveChatIdleDelayMs(config, value) / 1000),
    maxActivityMinutes: Math.round(effectiveMaxActivityMs(config, value) / 60_000),
    maxWakesPerHour: effectiveMaxWakesPerHour(config, value),
    napMinMinutes: Math.round(nap.minMs / 60_000),
    napMaxMinutes: Math.round(nap.maxMs / 60_000),
  }
}
