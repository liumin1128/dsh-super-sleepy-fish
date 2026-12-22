import { randomUUID } from 'node:crypto'
import {
  formatDuration,
  formatLocal,
  isFixedSleep,
  nextFixedSleepStart,
  nextFixedWake,
  zonedDayKey,
} from './time.js'
import {
  effectiveChatIdleDelayMs,
  effectiveMaxActivityMs,
  effectiveMaxWakesPerHour,
  effectiveNapRangeMs,
  energyOrDefault,
  ENERGY_DEFAULT,
} from './energy.js'

export const STATE_VERSION = 1
const HOUR_MS = 3600000
const MINUTE_MS = 60000
const HARD_MAX_ALARM_MINUTES = 24 * 60

function freshState(now, config) {
  const state = {
    version: STATE_VERSION,
    phase: isFixedSleep(now, config) ? 'sleeping' : 'awake',
    paused: false,
    awakeReason: null,
    awakeSince: isFixedSleep(now, config) ? null : now,
    sleepKind: isFixedSleep(now, config) ? 'fixed' : null,
    sleepSince: isFixedSleep(now, config) ? now : null,
    wakeAt: isFixedSleep(now, config) ? nextFixedWake(now, config) : null,
    wakeCause: isFixedSleep(now, config) ? 'fixed' : null,
    alarmAt: null,
    alarmReason: null,
    dozeAt: null,
    awaitingChatSleep: false,
    energyDeferred: false,
    wakeCycle: null,
    cycleCancelRequested: null,
    wakeTimestamps: [],
    lastChatActivityAt: null,
    lastUserMessageAt: null,
    lastWakeAt: null,
    lastSleepAt: null,
    lastActivityAt: null,
    lastProactiveAt: null,
    proactiveDay: null,
    proactiveCount: 0,
    chatSessionIds: [],
    lastError: null,
    createdAt: now,
    updatedAt: now,
  }
  return state
}

function normalizeLoadedState(raw, now, config) {
  if (!raw || typeof raw !== 'object' || raw.version !== STATE_VERSION || raw.__corrupt === true) {
    return { state: freshState(now, config), recovered: raw != null }
  }
  const base = freshState(now, config)
  const state = { ...base, ...raw }
  state.wakeTimestamps = Array.isArray(raw.wakeTimestamps) ? raw.wakeTimestamps.filter(Number.isFinite) : []
  state.chatSessionIds = Array.isArray(raw.chatSessionIds) ? raw.chatSessionIds.filter((id) => typeof id === 'string') : []
  state.paused = raw.paused === true
  state.awaitingChatSleep = raw.awaitingChatSleep === true
  state.energyDeferred = raw.energyDeferred === true
  if (state.phase !== 'sleeping' && state.phase !== 'awake') {
    return { state: freshState(now, config), recovered: true }
  }
  // A wake cycle that was live when the process stopped cannot be adopted by a
  // new process. Keep the awake phase; the next tick opens a fresh session.
  if (state.wakeCycle && typeof state.wakeCycle === 'object') {
    state.wakeCycle = null
    state.cycleCancelRequested = null
    if (state.phase === 'awake') {
      state.awakeReason = 'cycle'
      state.awakeSince = state.awakeSince ?? now
    }
  } else {
    state.wakeCycle = null
    state.cycleCancelRequested = null
  }
  if (state.phase === 'sleeping' && !Number.isFinite(state.wakeAt)) {
    state.wakeAt = nextFixedWake(now, config)
    state.wakeCause = state.wakeCause ?? 'fixed'
    state.sleepKind = state.sleepKind ?? 'fixed'
  }
  return { state, recovered: false }
}

function clampAlarm(minutes) {
  if (minutes === null || minutes === undefined) return null
  const value = Number(minutes)
  if (!Number.isFinite(value)) return null
  return Math.min(HARD_MAX_ALARM_MINUTES, Math.max(1, Math.round(value)))
}

/**
 * The biological clock and sleep/wake state machine.
 *
 * It owns only timing, durable state, and calls into injected adapters. The
 * agent/session implementation lives in the Host adapter, which makes this
 * class fully testable with a fake clock and a fake wake runner.
 */
export class FishLife {
  constructor({
    config,
    notebook,
    store,
    runner,
    logger = console,
    now = () => Date.now(),
    random = Math.random,
    getChatBusy = () => false,
    getEnergy = () => ENERGY_DEFAULT,
  }) {
    this.config = config
    this.notebook = notebook
    this.store = store
    this.runner = runner
    this.logger = logger
    this.now = now
    this.random = random
    this.getChatBusy = getChatBusy
    this.getEnergy = getEnergy
    this.state = null
    this.closed = false
    this._started = false
    this._queue = Promise.resolve()
    this._cyclePromise = null
  }

  _log(level, message) {
    const fn = typeof this.logger?.[level] === 'function'
      ? this.logger[level].bind(this.logger)
      : (level === 'error' && typeof this.logger?.error === 'function' ? this.logger.error.bind(this.logger) : undefined)
    if (fn) fn.call(this.logger, `[super-sleepy-fish] ${message}`)
  }

  _energy() {
    try {
      return energyOrDefault(this.getEnergy())
    } catch {
      return ENERGY_DEFAULT
    }
  }

  _chatIdleDelayMs() {
    return effectiveChatIdleDelayMs(this.config, this._energy())
  }

  _maxActivityMs() {
    return effectiveMaxActivityMs(this.config, this._energy())
  }

  _maxWakesPerHour() {
    return effectiveMaxWakesPerHour(this.config, this._energy())
  }

  _napRangeMs() {
    return effectiveNapRangeMs(this.config, this._energy())
  }

  _enqueue(task) {
    const run = this._queue.then(task, task)
    this._queue = run.catch(() => {})
    return run
  }

  async _persist(now = this.now()) {
    if (this.closed) return
    this.state.updatedAt = now
    await this.store.save(structuredClone(this.state))
  }

  async init() {
    return this._enqueue(async () => {
      if (this._started) return
      const loaded = await this.store.load()
      const now = this.now()
      const result = normalizeLoadedState(loaded, now, this.config)
      this.state = result.state
      this._started = true
      if (result.recovered) this._log('warn', '状态文件缺失或损坏，已从一份新的大肥鱼开始生活')
      if (!loaded || loaded.__corrupt === true || loaded.version !== STATE_VERSION) {
        await this.store.save(structuredClone(this.state))
      }
    })
  }

  /** Advance the clock-driven lifecycle. Safe to call repeatedly and concurrently. */
  tick() {
    return this._enqueue(() => this._tick())
  }

  async _tick() {
    if (this.closed || !this.state || this.state.paused) return
    const now = this.now()
    const s = this.state
    const fixed = isFixedSleep(now, this.config)

    if (fixed) {
      if (s.wakeCycle) {
        if (this.getChatBusy()) return
        await this._requestCancel('fixed-sleep', now)
        return
      }
      if (s.phase === 'awake') {
        if (this.getChatBusy()) return
        await this._goToSleep('fixed', { reason: 'fixed-sleep' }, now)
        return
      }
      const target = nextFixedWake(now, this.config)
      if (s.wakeAt !== target) {
        s.wakeAt = target
        if (s.alarmAt != null) s.wakeCause = 'alarm'
        else s.wakeCause = s.wakeCause ?? 'fixed'
        s.sleepKind = 'fixed'
        await this._persist(now)
      }
      return
    }

    if (s.phase === 'sleeping') {
      if (s.wakeAt == null) {
        s.wakeAt = now + this._naturalNapDelay()
        s.wakeCause = s.wakeCause ?? 'natural'
        await this._persist(now)
      }
      if (now >= s.wakeAt) {
        if (this._energy() <= 0) {
          await this._deferLowEnergyWake(now)
          return
        }
        await this._wakeUp(now)
      }
      return
    }

    if (s.phase === 'awake') {
      if (s.wakeCycle) {
        if (this._energy() <= 0) {
          await this._requestCancel('energy-zero', now)
          return
        }
        if (now - s.wakeCycle.startedAt > this._maxActivityMs()) {
          await this._requestCancel('timeout', now)
        }
        return
      }
      if (s.awakeReason === 'chat') {
        if (this.getChatBusy()) return
        if (s.awaitingChatSleep || this._energy() <= 0 || (s.dozeAt != null && now >= s.dozeAt)) {
          await this._goToSleep(null, { reason: s.awaitingChatSleep ? 'asked-to-sleep' : 'dozed-off' }, now)
        }
        return
      }
      if (this._energy() <= 0) {
        await this._goToSleep(null, { reason: 'energy-zero' }, now)
        return
      }
      await this._startWakeCycle(now)
    }
  }

  _naturalNapDelay() {
    const range = this._napRangeMs()
    const min = range.minMs
    const max = Math.max(min, range.maxMs)
    const fraction = Math.min(0.999999, Math.max(0, Number(this.random()) || 0))
    return Math.round(min + fraction * (max - min))
  }

  async _deferLowEnergyWake(now) {
    const s = this.state
    s.wakeAt = now + 15 * MINUTE_MS
    s.wakeCause = 'natural'
    s.sleepKind = 'natural'
    s.alarmAt = null
    s.alarmReason = null
    s.energyDeferred = true
    s.wakeCycle = null
    s.cycleCancelRequested = null
    await this._persist(now)
    this._log('info', '精力值是 0，不会醒来自主活动；继续安安静静地睡，15 分钟后再看一眼')
  }

  async _wakeUp(now) {
    const s = this.state
    const cause = s.wakeCause ?? (s.alarmAt != null ? 'alarm' : 'natural')
    s.phase = 'awake'
    s.awakeReason = 'cycle'
    s.awakeSince = now
    s.lastWakeAt = now
    s.wakeAt = null
    s.sleepKind = null
    s.sleepSince = null
    s.lastWakeCause = cause
    s.alarmAt = null
    s.alarmReason = null
    s.dozeAt = null
    s.awaitingChatSleep = false
    s.energyDeferred = false
    s.wakeCycle = null
    s.cycleCancelRequested = null
    await this._persist(now)
    await this._startWakeCycle(now, cause)
  }

  async _startWakeCycle(now, wakeCause = this.state.wakeCause ?? 'natural') {
    const s = this.state
    if (s.wakeCycle) return
    const recent = s.wakeTimestamps.filter((t) => now - t < HOUR_MS)
    if (recent.length >= this._maxWakesPerHour()) {
      s.wakeTimestamps = recent
      this._log('warn', '一小时内醒来的次数过多，先安静地多睡一会儿')
      await this._goToSleep(null, { overrideWakeAt: now + 15 * MINUTE_MS, reason: 'too-many-wakes' }, now)
      return
    }
    s.wakeTimestamps = [...recent, now]
    const cycle = { id: randomUUID(), startedAt: now, sessionId: null, title: null }
    s.wakeCycle = cycle
    s.cycleCancelRequested = null
    s.awakeReason = 'cycle'
    s.awakeSince = s.awakeSince ?? now
    s.lastError = null
    await this._persist(now)
    this._launchCycle(cycle, wakeCause)
  }

  _launchCycle(cycle, wakeCause) {
    const promise = (async () => {
      let result
      try {
        result = await this.runner.runCycle({ cycleId: cycle.id, startedAt: cycle.startedAt, wakeCause })
      } catch (error) {
        result = { status: 'error', error: error instanceof Error ? error.message : String(error) }
      }
      if (this.closed) return
      try {
        await this._enqueue(() => this._completeCycle(cycle.id, result))
      } catch (error) {
        this._log('error', `处理醒来的结果时出错：${error instanceof Error ? error.message : String(error)}`)
      }
    })()
    this._cyclePromise = promise
  }

  async _requestCancel(reason, now) {
    const s = this.state
    if (!s.wakeCycle || s.cycleCancelRequested === s.wakeCycle.id) return
    s.cycleCancelRequested = s.wakeCycle.id
    await this._persist(now)
    try {
      await this.runner.cancelActiveCycle?.(reason)
    } catch (error) {
      this._log('warn', `取消当前清醒会话失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }

  async _completeCycle(cycleId, result) {
    if (this.closed || !this.state) return
    const s = this.state
    if (!s.wakeCycle || s.wakeCycle.id !== cycleId) return
    const now = this.now()
    s.wakeCycle = null
    s.cycleCancelRequested = null
    if (s.paused) {
      await this._persist(now)
      return
    }

    if (result?.status === 'error') {
      s.lastError = String(result.error ?? '未知错误')
      this._log('warn', `这次醒来没能完成：${s.lastError}`)
      await this._goToSleep(null, { overrideWakeAt: now + this.config.retryAfterErrorMs, reason: 'error-retry' }, now)
      return
    }

    const isFixedNow = isFixedSleep(now, this.config)
    const chatRecentlyActive = s.lastChatActivityAt != null && now - s.lastChatActivityAt < this._chatIdleDelayMs()
    const chatOccupiesTheFish = this.getChatBusy() || s.awaitingChatSleep || chatRecentlyActive

    if (isFixedNow) {
      if (chatOccupiesTheFish) {
        s.phase = 'awake'
        s.awakeReason = 'chat'
        s.awakeSince = s.awakeSince ?? now
        s.dozeAt = s.awaitingChatSleep ? now : (s.lastChatActivityAt ?? now) + this._chatIdleDelayMs()
        await this._persist(now)
        return
      }
      await this._goToSleep('fixed', { reason: 'fixed-sleep' }, now)
      return
    }

    if (result?.status === 'cancelled') {
      if (chatOccupiesTheFish) {
        s.phase = 'awake'
        s.awakeReason = 'chat'
        s.awakeSince = s.awakeSince ?? now
        s.dozeAt = s.awaitingChatSleep ? now : (s.lastChatActivityAt ?? now) + this._chatIdleDelayMs()
        await this._persist(now)
        return
      }
      await this._goToSleep(null, { reason: 'cancelled' }, now)
      return
    }

    s.lastActivityAt = now
    if (chatOccupiesTheFish) {
      s.phase = 'awake'
      s.awakeReason = 'chat'
      s.awakeSince = s.awakeSince ?? now
      s.dozeAt = s.awaitingChatSleep ? now : (s.lastChatActivityAt ?? now) + this._chatIdleDelayMs()
      await this._persist(now)
      return
    }

    const alarmMinutes = clampAlarm(result?.alarmMinutes)
    if (alarmMinutes != null) {
      s.alarmAt = now + alarmMinutes * MINUTE_MS
      s.alarmReason = '大肥鱼自己定的闹钟'
    }
    await this._goToSleep(result?.alarmMinutes != null ? 'alarm' : 'natural', { reason: result?.status ?? 'finished' }, now)
  }

  async _goToSleep(kind, options, now) {
    const s = this.state
    if (options?.alarmMinutes != null) {
      const minutes = clampAlarm(options.alarmMinutes)
      if (minutes != null) {
        s.alarmAt = now + minutes * MINUTE_MS
        s.alarmReason = '大肥鱼自己定的闹钟'
      }
    }

    const fixedNow = isFixedSleep(now, this.config)
    const hasPendingAlarm = typeof s.alarmAt === 'number' && s.alarmAt > now
    const alarmDriven = hasPendingAlarm && !fixedNow && kind !== 'fixed'
    let wakeAt
    let wakeCause
    let sleepKind = kind

    if (options?.overrideWakeAt != null) {
      wakeAt = options.overrideWakeAt
      wakeCause = alarmDriven ? 'alarm' : 'natural'
      sleepKind = alarmDriven ? 'alarm' : 'natural'
    } else if (fixedNow || kind === 'fixed') {
      wakeAt = nextFixedWake(now, this.config)
      wakeCause = hasPendingAlarm ? 'alarm' : 'fixed'
      sleepKind = 'fixed'
    } else if (alarmDriven) {
      wakeAt = s.alarmAt
      wakeCause = 'alarm'
      sleepKind = 'alarm'
    } else {
      wakeAt = now + this._naturalNapDelay()
      wakeCause = 'natural'
      sleepKind = 'natural'
    }

    s.phase = 'sleeping'
    s.sleepKind = sleepKind ?? 'natural'
    s.sleepSince = now
    s.lastSleepAt = now
    s.wakeAt = wakeAt
    s.wakeCause = wakeCause
    s.lastSleepReason = options?.reason ?? sleepKind ?? 'natural'
    s.awakeReason = null
    s.awakeSince = null
    s.dozeAt = null
    s.awaitingChatSleep = false
    s.energyDeferred = false
    s.wakeCycle = null
    s.cycleCancelRequested = null
    s.alarmAt = null
    s.alarmReason = null
    await this._persist(now)
    this._log('info', `睡着了（${s.sleepKind}），预计 ${formatLocal(wakeAt, this.config.timezone)} 醒来`)
  }

  noteUserMessage(now = this.now()) {
    return this._enqueue(async () => {
      if (this.closed || this.state.paused) return
      const s = this.state
      s.lastUserMessageAt = now
      s.lastChatActivityAt = now
      s.awaitingChatSleep = false
      if (s.phase === 'sleeping') {
        s.phase = 'awake'
        s.awakeReason = 'chat'
        s.awakeSince = now
        s.energyDeferred = false
        s.sleepKind = null
        s.sleepSince = null
        s.wakeAt = null
        s.wakeCause = null
        s.dozeAt = now + this._chatIdleDelayMs()
      } else {
        if (!s.wakeCycle && s.awakeReason !== 'cycle') s.awakeReason = 'chat'
        s.dozeAt = now + this._chatIdleDelayMs()
      }
      await this._persist(now)
    })
  }

  noteChatActivity(now = this.now()) {
    return this._enqueue(async () => {
      if (this.closed || this.state.paused) return
      const s = this.state
      s.lastChatActivityAt = now
      if (s.phase === 'sleeping') s.lastChatActivityAt = now
      else if (s.awakeReason === 'chat' && !s.awaitingChatSleep && !s.wakeCycle) {
        s.dozeAt = now + this._chatIdleDelayMs()
      }
      await this._persist(now)
    })
  }

  noteChatIdle(now = this.now()) {
    return this._enqueue(async () => {
      if (this.closed || this.state.paused) return
      const s = this.state
      s.lastChatActivityAt = now
      if (s.phase === 'awake' && s.awakeReason === 'chat' && !s.awaitingChatSleep && !s.wakeCycle) {
        s.dozeAt = now + this._chatIdleDelayMs()
      }
      await this._persist(now)
    })
  }

  requestChatSleep({ alarmMinutes = null } = {}, now = this.now()) {
    return this._enqueue(async () => {
      if (this.closed || this.state.paused) return { ok: false, error: '大肥鱼的生活时钟现在是暂停的' }
      const s = this.state
      if (s.phase === 'sleeping' && !s.wakeCycle) {
        return { ok: true, wakingAt: s.wakeAt }
      }
      if (alarmMinutes != null) {
        const minutes = clampAlarm(alarmMinutes)
        if (minutes == null) return { ok: false, error: '闹钟时间需要在 1 到 1440 分钟之间' }
        s.alarmAt = now + minutes * MINUTE_MS
        s.alarmReason = '大肥鱼自己定的闹钟'
      }
      s.phase = 'awake'
      s.awakeReason = 'chat'
      s.awakeSince = s.awakeSince ?? now
      s.awaitingChatSleep = true
      s.dozeAt = now
      if (s.wakeCycle) {
        if (s.cycleCancelRequested !== s.wakeCycle.id) {
          s.cycleCancelRequested = s.wakeCycle.id
          await this._persist(now)
          try {
            await this.runner.cancelActiveCycle?.('asked-to-sleep')
          } catch (error) {
            this._log('warn', `停止当前清醒会话失败：${String(error)}`)
          }
        }
        return { ok: true, pending: true }
      }
      await this._persist(now)
      await this._goToSleep(null, { reason: 'asked-to-sleep' }, now)
      return { ok: true, wakingAt: s.wakeAt }
    })
  }

  setAlarm(minutes, reason = '大肥鱼自己定的闹钟', now = this.now()) {
    return this._enqueue(async () => {
      if (this.closed) return { ok: false, error: '插件已经停止' }
      const value = clampAlarm(minutes)
      if (value == null || Number(minutes) < 1) return { ok: false, error: '闹钟时间需要在 1 到 1440 分钟之间' }
      const s = this.state
      s.alarmAt = now + value * MINUTE_MS
      s.alarmReason = String(reason ?? '').trim() || '大肥鱼自己定的闹钟'
      await this._persist(now)
      return { ok: true, alarmAt: s.alarmAt, minutes: value }
    })
  }

  sleepNow({ alarmMinutes = null } = {}, now = this.now()) {
    return this._enqueue(async () => {
      if (this.closed) return { ok: false, error: '插件已经停止' }
      const s = this.state
      if (alarmMinutes != null) {
        const minutes = clampAlarm(alarmMinutes)
        if (minutes == null) return { ok: false, error: '闹钟时间需要在 1 到 1440 分钟之间' }
        s.alarmAt = now + minutes * MINUTE_MS
        s.alarmReason = '大肥鱼自己定的闹钟'
      }
      if (s.wakeCycle) {
        s.awaitingChatSleep = true
        s.dozeAt = now
        await this._requestCancel('sleep-now', now)
        return { ok: true, pending: true }
      }
      if (s.phase === 'sleeping') {
        if (alarmMinutes != null) {
          const minutes = clampAlarm(alarmMinutes)
          if (isFixedSleep(now, this.config)) s.wakeAt = nextFixedWake(now, this.config)
          else s.wakeAt = now + minutes * MINUTE_MS
          s.wakeCause = 'alarm'
          await this._persist(now)
        }
        return { ok: true, wakingAt: s.wakeAt }
      }
      await this._goToSleep(null, { reason: 'sleep-now' }, now)
      return { ok: true, wakingAt: s.wakeAt }
    })
  }

  wakeNow(now = this.now()) {
    return this._enqueue(async () => {
      if (this.closed) return { ok: false, error: '插件已经停止' }
      if (this.state.paused) return { ok: false, error: '生活时钟暂停中，请先 /fish resume' }
      if (this._energy() <= 0) {
        return { ok: false, error: '大肥鱼现在的精力值是 0，不会自主醒来活动；给她发消息，她回复完就会犯困。' }
      }
      if (isFixedSleep(now, this.config)) {
        return { ok: false, error: `现在是固定睡眠时间，大肥鱼会在 ${formatLocal(nextFixedWake(now, this.config), this.config.timezone)} 自然醒。` }
      }
      const s = this.state
      if (s.phase === 'sleeping') {
        s.phase = 'awake'
        s.awakeReason = 'cycle'
        s.awakeSince = now
        s.wakeAt = null
        s.wakeCause = 'manual'
        s.sleepKind = null
        s.sleepSince = null
        s.alarmAt = null
        await this._persist(now)
      }
      if (!s.wakeCycle) await this._startWakeCycle(now, 'manual')
      return { ok: true }
    })
  }

  /**
   * Called after the UI raises energy from 0. If the fish was only resting
   * because it had no energy, wake now (unless this is still fixed sleep).
   */
  resumeFromEnergyRest(now = this.now()) {
    return this._enqueue(async () => {
      const s = this.state
      if (this.closed || !s || s.phase !== 'sleeping' || s.energyDeferred !== true || this._energy() <= 0) {
        return { ok: false, resumed: false }
      }
      if (isFixedSleep(now, this.config)) return { ok: true, resumed: false }
      s.wakeAt = now
      s.energyDeferred = false
      await this._persist(now)
      return { ok: true, resumed: true }
    })
  }

  pause() {
    return this._enqueue(async () => {
      if (this.closed) return { ok: false, error: '插件已经停止' }
      const s = this.state
      if (s.paused) return { ok: true, already: true }
      s.paused = true
      await this._persist(this.now())
      if (s.wakeCycle && s.cycleCancelRequested !== s.wakeCycle.id) {
        s.cycleCancelRequested = s.wakeCycle.id
        await this._persist(this.now())
        try {
          await this.runner.cancelActiveCycle?.('pause')
        } catch (error) {
          this._log('warn', `暂停时停止当前清醒会话失败：${String(error)}`)
        }
      }
      this._log('info', '生活时钟已暂停')
      return { ok: true }
    })
  }

  resume() {
    return this._enqueue(async () => {
      if (this.closed) return { ok: false, error: '插件已经停止' }
      if (!this.state.paused) return { ok: true, already: true }
      this.state.paused = false
      await this._persist(this.now())
      this._log('info', '生活时钟已继续')
      return { ok: true }
    })
  }

  addChatSession(sessionId) {
    return this._enqueue(async () => {
      if (this.closed || typeof sessionId !== 'string' || sessionId === '') return
      const s = this.state
      if (!s.chatSessionIds.includes(sessionId)) {
        s.chatSessionIds.push(sessionId)
        await this._persist(this.now())
      }
    })
  }

  attachCycleSession(cycleId, sessionId, title = null) {
    return this._enqueue(async () => {
      if (this.closed || this.state.wakeCycle?.id !== cycleId) return
      this.state.wakeCycle.sessionId = sessionId
      this.state.wakeCycle.title = title
      await this._persist(this.now())
    })
  }

  /** Atomically claim one proactive-contact slot for today. */
  reserveProactive(now = this.now()) {
    return this._enqueue(async () => {
      if (this.closed) return { ok: false, error: '插件已经停止' }
      const s = this.state
      const day = zonedDayKey(now, this.config.timezone)
      if (s.proactiveDay !== day) {
        s.proactiveDay = day
        s.proactiveCount = 0
      }
      if (s.lastProactiveAt != null && now - s.lastProactiveAt < this.config.proactiveMinIntervalMs) {
        const wait = this.config.proactiveMinIntervalMs - (now - s.lastProactiveAt)
        return { ok: false, error: `刚刚才找过老大，再等 ${formatDuration(wait)} 吧` }
      }
      if (s.proactiveCount >= this.config.proactiveMaxPerDay) {
        return { ok: false, error: '今天已经给老大发了好多消息啦，剩下的留到明天再说' }
      }
      s.proactiveCount += 1
      s.lastProactiveAt = now
      await this._persist(now)
      return { ok: true }
    })
  }

  refundProactive(now = this.now()) {
    return this._enqueue(async () => {
      if (this.closed) return
      const s = this.state
      if (s.lastProactiveAt === now && s.proactiveCount > 0) {
        s.proactiveCount -= 1
        s.lastProactiveAt = null
        await this._persist(now)
      }
    })
  }

  getStatus(now = this.now()) {
    const s = this.state
    if (!s) return null
    const fixed = isFixedSleep(now, this.config)
    return {
      phase: s.paused ? 'paused' : s.phase,
      underlyingPhase: s.phase,
      paused: s.paused,
      awakeReason: s.awakeReason,
      sleepKind: s.sleepKind,
      wakeCause: s.wakeCause,
      isFixedSleepNow: fixed,
      wakeAt: s.wakeAt,
      wakeAtLocal: s.wakeAt != null ? formatLocal(s.wakeAt, this.config.timezone) : null,
      wakeInMs: s.wakeAt != null ? Math.max(0, s.wakeAt - now) : null,
      dozeAt: s.dozeAt,
      dozeAtLocal: s.dozeAt != null ? formatLocal(s.dozeAt, this.config.timezone) : null,
      awaitingChatSleep: s.awaitingChatSleep,
      alarmAt: s.alarmAt,
      alarmReason: s.alarmReason,
      activeCycle: s.wakeCycle,
      lastWakeAt: s.lastWakeAt,
      lastSleepAt: s.lastSleepAt,
      lastActivityAt: s.lastActivityAt,
      lastError: s.lastError,
      nextFixedSleepAt: nextFixedSleepStart(now, this.config),
      nextFixedWakeAt: nextFixedWake(now, this.config),
      timezone: this.config.timezone,
      lastProactiveAt: s.lastProactiveAt,
      proactiveCount: s.proactiveCount,
      proactiveDay: s.proactiveDay,
      energy: this._energy(),
    }
  }

  async shutdown() {
    let shouldCancel = false
    await this._enqueue(async () => {
      if (this.closed) return
      this.closed = true
      if (this.state?.wakeCycle) {
        this.state.cycleCancelRequested = this.state.wakeCycle.id
        shouldCancel = true
      }
    })
    if (shouldCancel) {
      try {
        await this.runner.cancelActiveCycle?.('shutdown')
      } catch {
        // Shutdown continues to the bounded wait below.
      }
      if (this._cyclePromise) {
        await Promise.race([
          this._cyclePromise.catch(() => {}),
          new Promise((resolve) => setTimeout(resolve, 5000)),
        ])
      }
    }
    // `_completeCycle` is intentionally inert after `closed`; leave a resumable
    // awake state for the next Host activation instead of a stale in-flight cycle.
    const s = this.state
    if (s?.wakeCycle) {
      s.wakeCycle = null
      s.cycleCancelRequested = null
      if (s.phase === 'awake') {
        s.awakeReason = 'cycle'
        s.awakeSince = s.awakeSince ?? this.now()
      }
      this.closed = false
      try {
        await this._persist(this.now())
      } catch {
        // no-op
      }
      this.closed = true
    }
  }
}
