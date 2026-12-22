/** Calendar-clock helpers that work in any IANA time zone without external dependencies. */

const formatterCache = new Map()

function formatter(timeZone) {
  let value = formatterCache.get(timeZone)
  if (value === undefined) {
    value = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
      weekday: 'short',
    })
    formatterCache.set(timeZone, value)
  }
  return value
}

export function getZonedParts(ms, timeZone) {
  const result = {}
  for (const part of formatter(timeZone).formatToParts(new Date(ms))) {
    if (part.type !== 'literal') result[part.type] = part.value
  }
  return {
    year: Number(result.year),
    month: Number(result.month),
    day: Number(result.day),
    hour: Number(result.hour),
    minute: Number(result.minute),
    second: Number(result.second),
    weekday: result.weekday,
  }
}

export function minuteOfDay(ms, timeZone) {
  const parts = getZonedParts(ms, timeZone)
  return parts.hour * 60 + parts.minute
}

/** Convert a wall-clock date/time in `timeZone` to a UTC epoch in milliseconds. */
export function epochForZoned(parts, timeZone) {
  const target = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour ?? 0, parts.minute ?? 0, parts.second ?? 0)
  let candidate = target
  for (let i = 0; i < 4; i += 1) {
    const actual = getZonedParts(candidate, timeZone)
    const actualAsUtc = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute, actual.second)
    const diff = target - actualAsUtc
    if (diff === 0) break
    candidate += diff
  }
  return candidate
}

function nextCalendarDate(parts, dayOffset = 1) {
  const shifted = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + dayOffset))
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  }
}

/** Next epoch at which the local clock shows `hour:minute`, strictly after `ms`. */
export function nextTimeOfDay(ms, hour, minute, timeZone, { inclusive = false } = {}) {
  const parts = getZonedParts(ms, timeZone)
  let candidate = epochForZoned({ ...parts, hour, minute, second: 0 }, timeZone)
  if (candidate < ms || (!inclusive && candidate === ms)) {
    const next = nextCalendarDate(parts, 1)
    candidate = epochForZoned({ ...next, hour, minute, second: 0 }, timeZone)
  }
  return candidate
}

export function isInMinuteWindow(minutes, startMinutes, endMinutes) {
  if (startMinutes < endMinutes) return minutes >= startMinutes && minutes < endMinutes
  return minutes >= startMinutes || minutes < endMinutes
}

export function isFixedSleep(ms, config) {
  return isInMinuteWindow(minuteOfDay(ms, config.timezone), config.fixedSleepStartMinutes, config.fixedSleepEndMinutes)
}

/** Return the next fixed-sleep end at or after `ms` (used for wake times). */
export function nextFixedWake(ms, config) {
  return nextTimeOfDay(ms, Math.floor(config.fixedSleepEndMinutes / 60), config.fixedSleepEndMinutes % 60, config.timezone, { inclusive: true })
}

/** Return the next fixed-sleep start at or after `ms` (used for display). */
export function nextFixedSleepStart(ms, config) {
  return nextTimeOfDay(ms, Math.floor(config.fixedSleepStartMinutes / 60), config.fixedSleepStartMinutes % 60, config.timezone, { inclusive: true })
}

export function zonedDayKey(ms, timeZone) {
  const parts = getZonedParts(ms, timeZone)
  return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`
}

export function formatLocal(ms, timeZone, { seconds = false } = {}) {
  const parts = getZonedParts(ms, timeZone)
  const base = `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')} ${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`
  return seconds ? `${base}:${String(parts.second).padStart(2, '0')}` : base
}

export function formatLocalHuman(ms, timeZone) {
  const parts = getZonedParts(ms, timeZone)
  const weekday = { Mon: '周一', Tue: '周二', Wed: '周三', Thu: '周四', Fri: '周五', Sat: '周六', Sun: '周日' }[parts.weekday] ?? ''
  return `${parts.year}年${parts.month}月${parts.day}日 ${weekday} ${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`
}

export function formatDuration(ms) {
  const totalSeconds = Math.max(0, Math.round(ms / 1000))
  if (totalSeconds < 60) return `${totalSeconds} 秒`
  const minutes = Math.floor(totalSeconds / 60)
  if (minutes < 60) return `${minutes} 分钟`
  const hours = Math.floor(minutes / 60)
  const restMinutes = minutes % 60
  if (hours < 24) return restMinutes === 0 ? `${hours} 小时` : `${hours} 小时 ${restMinutes} 分钟`
  const days = Math.floor(hours / 24)
  return `${days} 天 ${hours % 24} 小时`
}
