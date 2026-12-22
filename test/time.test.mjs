import test from 'node:test'
import assert from 'node:assert/strict'
import {
  epochForZoned,
  formatDuration,
  formatLocal,
  getZonedParts,
  isFixedSleep,
  nextFixedSleepStart,
  nextFixedWake,
  zonedDayKey,
} from '../lib/time.js'
import { normalizeConfig } from '../lib/config.js'

const tz = 'Asia/Shanghai'
const at = (text) => Date.parse(text)

test('zoned clock parts and local formatting use the configured timezone', () => {
  const ms = at('2026-12-22T08:30:15.000Z')
  const parts = getZonedParts(ms, tz)
  assert.equal(parts.year, 2026)
  assert.equal(parts.month, 12)
  assert.equal(parts.day, 22)
  assert.equal(parts.hour, 16)
  assert.equal(parts.minute, 30)
  assert.equal(formatLocal(ms, tz), '2026-12-22 16:30')
  assert.equal(formatLocal(ms, tz, { seconds: true }), '2026-12-22 16:30:15')
  assert.equal(zonedDayKey(ms, tz), '2026-12-22')
})

test('epochForZoned converts a wall time back to the exact instant', () => {
  const ms = epochForZoned({ year: 2026, month: 12, day: 22, hour: 16, minute: 30, second: 15 }, tz)
  assert.equal(new Date(ms).toISOString(), '2026-12-22T08:30:15.000Z')
})

test('fixed sleep window is [01:00, 09:00) local time', () => {
  const config = normalizeConfig({ timezone: tz, dataDir: '/tmp/fish-time-test' }, {})
  assert.equal(isFixedSleep(at('2026-12-22T00:00:00+08:00'), config), false)
  assert.equal(isFixedSleep(at('2026-12-22T00:59:59+08:00'), config), false)
  assert.equal(isFixedSleep(at('2026-12-22T01:00:00+08:00'), config), true)
  assert.equal(isFixedSleep(at('2026-12-22T08:59:59+08:00'), config), true)
  assert.equal(isFixedSleep(at('2026-12-22T09:00:00+08:00'), config), false)
  assert.equal(isFixedSleep(at('2026-12-22T23:59:59+08:00'), config), false)
})

test('nextFixedWake and nextFixedSleepStart handle before, inside and after the window', () => {
  const config = normalizeConfig({ timezone: tz, dataDir: '/tmp/fish-time-test' }, {})
  assert.equal(nextFixedWake(at('2026-12-22T00:30:00+08:00'), config), at('2026-12-22T09:00:00+08:00'))
  assert.equal(nextFixedWake(at('2026-12-22T02:00:00+08:00'), config), at('2026-12-22T09:00:00+08:00'))
  assert.equal(nextFixedWake(at('2026-12-22T10:00:00+08:00'), config), at('2026-12-23T09:00:00+08:00'))
  assert.equal(nextFixedSleepStart(at('2026-12-22T00:30:00+08:00'), config), at('2026-12-22T01:00:00+08:00'))
  assert.equal(nextFixedSleepStart(at('2026-12-22T10:00:00+08:00'), config), at('2026-12-23T01:00:00+08:00'))
})

test('fixed sleep can wrap past midnight when configured that way', () => {
  const config = normalizeConfig({ timezone: tz, fixedSleepStart: '23:00', fixedSleepEnd: '07:00', dataDir: '/tmp/fish-time-test' }, {})
  assert.equal(isFixedSleep(at('2026-12-22T22:59:00+08:00'), config), false)
  assert.equal(isFixedSleep(at('2026-12-22T23:00:00+08:00'), config), true)
  assert.equal(isFixedSleep(at('2026-12-23T03:00:00+08:00'), config), true)
  assert.equal(isFixedSleep(at('2026-12-23T07:00:00+08:00'), config), false)
  assert.equal(nextFixedWake(at('2026-12-22T23:30:00+08:00'), config), at('2026-12-23T07:00:00+08:00'))
  assert.equal(nextFixedWake(at('2026-12-23T03:00:00+08:00'), config), at('2026-12-23T07:00:00+08:00'))
})

test('formatDuration is human-readable', () => {
  assert.equal(formatDuration(45_000), '45 秒')
  assert.equal(formatDuration(15 * 60_000), '15 分钟')
  assert.equal(formatDuration(2 * 3600_000 + 5 * 60_000), '2 小时 5 分钟')
})
