import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeConfig } from '../lib/config.js'
import {
  describeEnergyEffects,
  effectiveChatIdleDelayMs,
  effectiveMaxActivityMs,
  effectiveMaxWakesPerHour,
  effectiveNapRangeMs,
  ENERGY_DEFAULT,
  isValidEnergy,
} from '../lib/energy.js'

const config = normalizeConfig({ timezone: 'Asia/Shanghai', dataDir: '/tmp/fish-energy-test' }, {})
const MIN = 60_000

test('energy 30 is the neutral default and keeps configured timings', () => {
  assert.equal(ENERGY_DEFAULT, 30)
  assert.equal(effectiveChatIdleDelayMs(config, 30), config.idleSleepDelayMs)
  assert.equal(effectiveMaxActivityMs(config, 30), config.maxActivityMs)
  assert.equal(effectiveMaxWakesPerHour(config, 30), config.maxWakesPerHour)
  assert.deepEqual(effectiveNapRangeMs(config, 30), {
    minMs: config.daytimeNapMinMs,
    maxMs: config.daytimeNapMaxMs,
  })
})

test('higher energy means more awake time, later sleepiness and shorter natural naps', () => {
  assert.ok(effectiveMaxActivityMs(config, 100) > effectiveMaxActivityMs(config, 30))
  assert.ok(effectiveChatIdleDelayMs(config, 100) > effectiveChatIdleDelayMs(config, 30))
  assert.ok(effectiveChatIdleDelayMs(config, 10) < effectiveChatIdleDelayMs(config, 30))
  assert.ok(effectiveMaxWakesPerHour(config, 100) > effectiveMaxWakesPerHour(config, 30))
  const highNap = effectiveNapRangeMs(config, 100)
  assert.ok(highNap.maxMs < config.daytimeNapMaxMs)
  assert.ok(highNap.minMs >= MIN)
  const lowNap = effectiveNapRangeMs(config, 10)
  assert.ok(lowNap.maxMs > config.daytimeNapMaxMs)
})

test('energy 0 disables autonomous timing and makes chat sleepiness immediate', () => {
  assert.equal(effectiveChatIdleDelayMs(config, 0), 0)
  assert.equal(effectiveMaxActivityMs(config, 0), 0)
  assert.equal(effectiveMaxWakesPerHour(config, 0), 0)
  const effects = describeEnergyEffects(config, 0)
  assert.equal(effects.energy, 0)
  assert.equal(effects.chatIdleSeconds, 0)
  assert.equal(effects.maxActivityMinutes, 0)
  assert.equal(effects.maxWakesPerHour, 0)
})

test('only integers from 0 through 100 are accepted; other values fall back for timing defaults', () => {
  assert.equal(isValidEnergy(0), true)
  assert.equal(isValidEnergy(30), true)
  assert.equal(isValidEnergy(100), true)
  assert.equal(isValidEnergy(-1), false)
  assert.equal(isValidEnergy(101), false)
  assert.equal(isValidEnergy(30.5), false)
  assert.equal(isValidEnergy('30'), false)
  assert.equal(effectiveChatIdleDelayMs(config, 999), config.idleSleepDelayMs)

  const effects = describeEnergyEffects(config, 100)
  assert.equal(effects.energy, 100)
  assert.equal(effects.maxActivityMinutes, 50)
  assert.equal(effects.chatIdleSeconds, 600)
  assert.equal(effects.maxWakesPerHour, 20)
})
