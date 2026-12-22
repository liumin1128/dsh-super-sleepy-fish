import test from 'node:test'
import assert from 'node:assert/strict'
import { FishLife } from '../lib/life.js'
import { normalizeConfig } from '../lib/config.js'

const TZ = 'Asia/Shanghai'
const at = (text) => Date.parse(text)
const MIN = 60_000

class MemoryStore {
  constructor() {
    this.saved = null
  }

  async load() {
    return this.saved === null ? null : structuredClone(this.saved)
  }

  async save(value) {
    this.saved = structuredClone(value)
  }
}

async function harness({ start = '2026-12-22T10:00:00+08:00', config = {}, initialStore = null, energy = 30 } = {}) {
  let now = at(start)
  let chatBusy = false
  let energyValue = energy
  const cycles = []
  const cancelled = []
  const notebookEntries = []
  let pending = null
  const store = initialStore ?? new MemoryStore()
  const resolvedConfig = normalizeConfig({
    timezone: TZ,
    dataDir: '/tmp/fish-life-unit-test',
    tickIntervalSeconds: 10,
    maxWakesPerHour: 50,
    ...config,
  }, {})
  const runner = {
    runCycle(context) {
      cycles.push(context)
      return new Promise((resolve) => {
        pending = { context, resolve }
      })
    },
    cancelActiveCycle(reason) {
      cancelled.push(reason)
    },
  }
  const life = new FishLife({
    config: resolvedConfig,
    notebook: { appendLifeEntry: async (entry) => { notebookEntries.push(entry) } },
    store,
    runner,
    logger: { info() {}, warn() {}, error() {} },
    now: () => now,
    random: () => 0.5,
    getChatBusy: () => chatBusy,
    getEnergy: () => energyValue,
  })
  await life.init()

  async function flush() {
    await new Promise((resolve) => setImmediate(resolve))
    await new Promise((resolve) => setImmediate(resolve))
    await life.tick()
  }

  return {
    life,
    store,
    cycles,
    cancelled,
    notebookEntries,
    setNow(value) {
      now = typeof value === 'number' ? value : at(value)
    },
    getNow: () => now,
    advance(ms) {
      now += ms
    },
    setChatBusy(value) {
      chatBusy = value
    },
    setEnergy(value) {
      energyValue = value
    },
    async finish(result = { status: 'finished' }) {
      assert.ok(pending, 'there should be a wake cycle waiting for a result')
      const current = pending
      pending = null
      current.resolve(result)
      await flush()
    },
    flush,
  }
}

test('fresh daytime start opens one independent wake cycle', async () => {
  const h = await harness()
  await h.life.tick()
  assert.equal(h.cycles.length, 1)
  assert.equal(h.life.getStatus().phase, 'awake')
  assert.equal(h.life.getStatus().activeCycle.id, h.cycles[0].cycleId)
  assert.equal(h.cycles[0].wakeCause, 'natural')
  await h.life.tick()
  assert.equal(h.cycles.length, 1, 'ticking again must not duplicate the session')
})

test('finishing an activity puts the fish to sleep until its next wake time', async () => {
  const h = await harness()
  await h.life.tick()
  h.advance(3 * MIN)
  await h.finish({ status: 'finished' })
  let status = h.life.getStatus()
  assert.equal(status.phase, 'sleeping')
  assert.equal(status.sleepKind, 'natural')
  assert.equal(status.wakeAt, h.getNow() + 62.5 * MIN)
  await h.life.tick()
  assert.equal(h.cycles.length, 1)
  h.setNow(status.wakeAt)
  await h.life.tick()
  assert.equal(h.cycles.length, 2)
  assert.equal(h.life.getStatus().phase, 'awake')
})

test('an alarm set by the fish overrides a daytime natural wake', async () => {
  const h = await harness()
  await h.life.tick()
  h.advance(MIN)
  const alarm = await h.life.setAlarm(15, '醒来继续看刚才的视频')
  assert.equal(alarm.ok, true)
  assert.equal(alarm.alarmAt, h.getNow() + 15 * MIN)
  h.advance(2 * MIN)
  await h.finish({ status: 'finished' })
  const status = h.life.getStatus()
  assert.equal(status.phase, 'sleeping')
  assert.equal(status.sleepKind, 'alarm')
  assert.equal(status.wakeAt, alarm.alarmAt)
  assert.equal(await h.life.getStatus().wakeCause, 'alarm')
})

test('a wake-cycle alarmMinutes result is respected', async () => {
  const h = await harness()
  await h.life.tick()
  h.advance(5 * MIN)
  await h.finish({ status: 'finished', alarmMinutes: 20 })
  const status = h.life.getStatus()
  assert.equal(status.wakeAt, h.getNow() + 20 * MIN)
  assert.equal(status.wakeCause, 'alarm')
  h.setNow(status.wakeAt)
  await h.life.tick()
  assert.equal(h.cycles.length, 2)
})

test('an explicitly null alarmMinutes result means a natural wake, not a one-minute alarm', async () => {
  const h = await harness()
  await h.life.tick()
  h.advance(MIN)
  await h.finish({ status: 'finished', alarmMinutes: null })
  const status = h.life.getStatus()
  assert.equal(status.wakeCause, 'natural')
  assert.equal(status.sleepKind, 'natural')
  assert.equal(status.wakeAt, h.getNow() + 62.5 * MIN)
})

test('fixed sleep [01:00, 09:00) blocks natural and alarm wakes until 09:00', async () => {
  const h = await harness({ start: '2026-12-22T02:00:00+08:00' })
  await h.life.tick()
  assert.equal(h.cycles.length, 0)
  assert.equal(h.life.getStatus().phase, 'sleeping')
  assert.equal(h.life.getStatus().wakeAt, at('2026-12-22T09:00:00+08:00'))
  h.setNow('2026-12-22T08:59:59+08:00')
  await h.life.tick()
  assert.equal(h.cycles.length, 0)
  h.setNow('2026-12-22T09:00:00+08:00')
  await h.life.tick()
  assert.equal(h.cycles.length, 1)
})

test('an alarm that would fire during fixed sleep is deferred to 09:00', async () => {
  const h = await harness({ start: '2026-12-22T00:30:00+08:00' })
  await h.life.tick()
  assert.equal(h.cycles.length, 1)
  h.setNow('2026-12-22T00:35:00+08:00')
  await h.life.setAlarm(60)
  await h.finish({ status: 'finished' })
  assert.equal(h.life.getStatus().wakeAt, at('2026-12-22T01:35:00+08:00'))
  h.setNow('2026-12-22T01:00:00+08:00')
  await h.life.tick()
  assert.equal(h.life.getStatus().wakeAt, at('2026-12-22T09:00:00+08:00'))
  h.setNow('2026-12-22T07:00:00+08:00')
  await h.life.tick()
  assert.equal(h.life.getStatus().phase, 'sleeping')
  assert.equal(h.cycles.length, 1)
  h.setNow('2026-12-22T09:00:00+08:00')
  await h.life.tick()
  assert.equal(h.cycles.length, 2)
  assert.equal(h.life.getStatus().wakeCause, 'alarm')
})

test('a message wakes the fish immediately during fixed sleep for a chat', async () => {
  const h = await harness({ start: '2026-12-22T02:00:00+08:00' })
  await h.life.init()
  await h.life.tick()
  h.setNow('2026-12-22T02:10:00+08:00')
  await h.life.noteUserMessage()
  let status = h.life.getStatus()
  assert.equal(status.phase, 'awake')
  assert.equal(status.awakeReason, 'chat')
  assert.equal(status.dozeAt, at('2026-12-22T02:13:00+08:00'))
  await h.life.tick()
  assert.equal(h.cycles.length, 0, 'a message wakes a chat, not an autonomous session')
  h.advance(3 * MIN)
  await h.life.tick()
  status = h.life.getStatus()
  assert.equal(status.phase, 'sleeping')
  assert.equal(status.sleepKind, 'fixed')
  assert.equal(status.wakeAt, at('2026-12-22T09:00:00+08:00'))
})

test('chat dozing waits for the chat agent to be idle', async () => {
  const h = await harness({ start: '2026-12-22T02:00:00+08:00' })
  await h.life.tick()
  h.setNow('2026-12-22T02:10:00+08:00')
  h.setChatBusy(true)
  await h.life.noteUserMessage()
  h.advance(10 * MIN)
  await h.life.tick()
  assert.equal(h.life.getStatus().phase, 'awake')
  h.setChatBusy(false)
  await h.life.tick()
  assert.equal(h.life.getStatus().phase, 'sleeping')
})

test('chat activity during an autonomous cycle defers sleep and resets the doze clock', async () => {
  const h = await harness()
  await h.life.tick()
  h.advance(MIN)
  h.setChatBusy(true)
  await h.life.noteUserMessage()
  h.setNow('2026-12-22T10:02:00+08:00')
  await h.finish({ status: 'finished' })
  let status = h.life.getStatus()
  assert.equal(status.phase, 'awake')
  assert.equal(status.awakeReason, 'chat')
  assert.equal(status.activeCycle, null)
  await h.life.tick()
  assert.equal(h.life.getStatus().phase, 'awake')
  h.setChatBusy(false)
  h.setNow('2026-12-22T10:04:00+08:00')
  await h.life.tick()
  status = h.life.getStatus()
  assert.equal(status.phase, 'sleeping')
  assert.equal(h.cycles.length, 1)
})

test('pausing cancels the active cycle, and resuming starts a fresh one', async () => {
  const h = await harness()
  await h.life.tick()
  await h.life.pause()
  assert.deepEqual(h.cancelled, ['pause'])
  assert.equal(h.life.getStatus().phase, 'paused')
  await h.finish({ status: 'cancelled', reason: 'pause' })
  assert.equal(h.life.getStatus().phase, 'paused')
  await h.life.tick()
  assert.equal(h.cycles.length, 1, 'paused engine must not start cycles')
  await h.life.resume()
  await h.life.tick()
  assert.equal(h.cycles.length, 2)
  assert.equal(h.life.getStatus().phase, 'awake')
})

test('runner error sends the fish to a timed retry sleep', async () => {
  const h = await harness()
  await h.life.tick()
  h.advance(MIN)
  await h.finish({ status: 'error', error: 'model unavailable' })
  const status = h.life.getStatus()
  assert.equal(status.phase, 'sleeping')
  assert.equal(status.wakeAt, h.getNow() + 15 * MIN)
  assert.match(status.lastError, /model unavailable/u)
})

test('maxWakesPerHour suppresses runaway autonomous cycles', async () => {
  const h = await harness({ config: { maxWakesPerHour: 1, daytimeNapMinMinutes: 5, daytimeNapMaxMinutes: 5 } })
  await h.life.tick()
  h.advance(3 * MIN)
  await h.finish({ status: 'finished' })
  const firstWakeAt = h.life.getStatus().wakeAt
  h.setNow(firstWakeAt)
  await h.life.tick()
  assert.equal(h.cycles.length, 1)
  assert.equal(h.life.getStatus().phase, 'sleeping')
  assert.equal(h.life.getStatus().wakeAt, h.getNow() + 15 * MIN)
})

test('sleepNow with an alarm cancels the current activity and goes to sleep', async () => {
  const h = await harness()
  await h.life.tick()
  await h.life.sleepNow({ alarmMinutes: 10 })
  assert.ok(h.cancelled.includes('sleep-now'))
  await h.finish({ status: 'cancelled', reason: 'sleep-now' })
  const status = h.life.getStatus()
  assert.equal(status.phase, 'sleeping')
  assert.equal(status.wakeAt, h.getNow() + 10 * MIN)
  assert.equal(status.wakeCause, 'alarm')
})

test('state persists across a new engine instance', async () => {
  const h = await harness()
  await h.life.tick()
  h.advance(3 * MIN)
  await h.finish({ status: 'finished' })
  const sleepingWakeAt = h.life.getStatus().wakeAt
  await h.life.shutdown()

  const h2 = await harness({ start: '2026-12-22T10:10:00+08:00', initialStore: h.store })
  // harness.init already loaded the same sleeping state; no cycle should start yet.
  await h2.life.tick()
  assert.equal(h2.cycles.length, 0)
  assert.equal(h2.life.getStatus().wakeAt, sleepingWakeAt)
  h2.setNow(sleepingWakeAt)
  await h2.life.tick()
  assert.equal(h2.cycles.length, 1)
})

test('energy 0 suppresses autonomous cycles, blocks manual wake, and resumes when energy returns', async () => {
  const h = await harness({ energy: 0 })
  await h.life.tick()
  assert.equal(h.cycles.length, 0, 'no autonomous cycle should start at zero energy')
  let status = h.life.getStatus()
  assert.equal(status.phase, 'sleeping')
  assert.equal(status.energy, 0)
  const due = status.wakeAt
  h.setNow(due)
  await h.life.tick()
  status = h.life.getStatus()
  assert.equal(h.cycles.length, 0)
  assert.equal(status.phase, 'sleeping')
  assert.equal(h.life.state.energyDeferred, true)
  assert.ok(status.wakeAt > h.getNow(), 'a zero-energy due wake is deferred instead of starting a cycle')
  const manual = await h.life.wakeNow()
  assert.equal(manual.ok, false)
  assert.match(manual.error, /精力值是 0/u)

  h.setEnergy(100)
  const resumed = await h.life.resumeFromEnergyRest()
  assert.equal(resumed.resumed, true)
  await h.life.tick()
  assert.equal(h.cycles.length, 1, 'raising energy after a zero-energy rest wakes the fish')
  assert.equal(h.life.getStatus().phase, 'awake')
})

test('energy 0 still lets the fish reply to a chat, then she gets sleepy right away', async () => {
  const h = await harness({ energy: 0 })
  await h.life.tick()
  assert.equal(h.life.getStatus().phase, 'sleeping')
  await h.life.noteUserMessage(h.getNow())
  h.setChatBusy(true)
  await h.life.tick()
  assert.equal(h.life.getStatus().phase, 'awake')
  assert.equal(h.life.getStatus().awakeReason, 'chat')
  h.setChatBusy(false)
  await h.life.tick()
  assert.equal(h.life.getStatus().phase, 'sleeping')
  assert.equal(h.cycles.length, 0, 'answering a chat never starts an autonomous cycle')
})

test('setting energy to 0 during a wake cycle cancels it as energy-zero', async () => {
  const h = await harness({ energy: 30 })
  await h.life.tick()
  assert.equal(h.cycles.length, 1)
  h.setEnergy(0)
  await h.life.tick()
  assert.deepEqual(h.cancelled, ['energy-zero'])
  await h.finish({ status: 'cancelled' })
  assert.equal(h.life.getStatus().phase, 'sleeping')
})

test('energy 100 lets an autonomous wake run well past the default 15 minute limit', async () => {
  const h = await harness({ energy: 100 })
  await h.life.tick()
  h.advance(20 * MIN)
  await h.life.tick()
  assert.equal(h.cancelled.length, 0, '20 minutes is fine at energy 100')
  h.advance(31 * MIN)
  await h.life.tick()
  assert.deepEqual(h.cancelled, ['timeout'], 'the scaled 50 minute limit still exists')
})
