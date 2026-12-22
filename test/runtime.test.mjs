import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { Readable } from 'node:stream'
import os from 'node:os'
import path from 'node:path'
import { FishRuntime } from '../index.js'
import { getZonedParts } from '../lib/time.js'

const TZ = 'Asia/Shanghai'
const SAFE_INHERITED = ['read', 'read_image', 'glob', 'grep', 'web_search', 'web_fetch', 'skill']
const QQ_AGENT_INHERITED = [...SAFE_INHERITED, 'qqbot_send_file']
const ALL_INHERITED = [
  ...SAFE_INHERITED,
  'cua_run_code',
  'terminal_open', 'terminal_send', 'qqbot_send_file', 'doubao_paint',
  'timeline_tree', 'write', 'edit', 'apply_patch', 'bash', 'plugin_manager',
]

function safeFixedWindow() {
  const p = getZonedParts(Date.now(), TZ)
  const start = (p.hour * 60 + p.minute + 180) % 1440
  const end = (start + 120) % 1440
  const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
  return { fixedSleepStart: fmt(start), fixedSleepEnd: fmt(end) }
}

function textOf(message) {
  return (message?.content ?? []).filter((b) => b?.type === 'text').map((b) => b.text).join('')
}

function createAgent(id, { preset = null, scenario = null, emit = null, inherited = ALL_INHERITED } = {}) {
  const sections = []
  const tools = new Map()
  const restrictions = []
  const records = { sections, tools, restrictions, relayMessages: [], autonomousMessages: [], events: [], inherited: [...inherited] }
  let pending = Promise.resolve()
  const agent = {
    id,
    status: 'idle',
    cancelled: false,
    records,
    session: {
      header: { id, ...(preset === null ? {} : { agentPreset: preset }) },
      snapshotEvents: () => records.events,
    },
    ctx: {
      systemPrompt: {
        section(definition) {
          sections.push(definition)
          return () => {}
        },
      },
      tools: {
        register(tool) {
          tools.set(tool.name, tool)
          return () => {}
        },
        restrict(filter) {
          if (Array.isArray(filter.allow)) {
            const unknown = filter.allow.filter((name) => !records.inherited.includes(name))
            if (unknown.length > 0) {
              throw new Error(`tools.restrict() names unknown inherited tool${unknown.length > 1 ? 's' : ''} ${unknown.map((name) => `"${name}"`).join(', ')}; known inherited tools: ${records.inherited.join(', ')}`)
            }
          }
          restrictions.push(filter)
          return () => {}
        },
        getAll() {
          return records.inherited.map((name) => ({ name }))
        },
      },
    },
    followup(message) {
      agent.status = 'running'
      emit?.('agent/status', { agent, status: 'running' })
      const text = textOf(message)
      if (text.startsWith('【醒来了】')) records.autonomousMessages.push(text)
      if (text.startsWith('【大肥鱼的手机消息草稿】')) records.relayMessages.push(text)
      pending = Promise.resolve()
        .then(() => scenario?.(agent, message, tools))
        .catch((error) => { records.scenarioError = error })
        .finally(() => {
          agent.status = 'idle'
          emit?.('agent/status', { agent, status: 'idle' })
        })
    },
    whenIdle() {
      return pending
    },
    cancel() {
      agent.cancelled = true
      records.release?.()
    },
  }
  return agent
}

async function waitFor(predicate, { timeout = 3000, interval = 10 } = {}) {
  const started = Date.now()
  while (!(await predicate())) {
    if (Date.now() - started > timeout) throw new Error('waitFor timed out')
    await new Promise((resolve) => setTimeout(resolve, interval))
  }
}

async function makeHarness({ scenario, prefs = null, initialAgents = [], inherited = ALL_INHERITED, sessionQuery = undefined, config = {}, bossActivity = null, settings = null } = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fish-runtime-'))
  await fs.mkdir(path.join(dir, 'workspace'), { recursive: true })
  if (settings !== null) await fs.writeFile(path.join(dir, 'settings.json'), JSON.stringify(settings))
  const prefsPath = path.join(dir, 'qq-prefs.json')
  if (prefs !== null) await fs.writeFile(prefsPath, JSON.stringify(prefs))
  const live = new Map(initialAgents.map((agent) => [agent.id, agent]))
  const listeners = new Map()
  const registeredCommands = []
  const resumeCalls = []
  const created = []
  const mounted = []
  const workspaceAttached = []
  const titles = []

  const ctx = {
    logger: { info() {}, warn() {}, error() {}, debug() {} },
    on(event, listener) {
      if (!listeners.has(event)) listeners.set(event, new Set())
      listeners.get(event).add(listener)
      return () => listeners.get(event)?.delete(listener)
    },
    emit(event, ...args) {
      for (const listener of listeners.get(event) ?? []) listener(...args)
    },
    get(name) {
      switch (name) {
        case 'agentPresets':
          return {
            resolve: async (id) => ({ id }),
            mount: async (_ctx, id) => { mounted.push(id) },
            presetForSession: (session) => session.header?.agentPreset ?? null,
          }
        case 'agentDefaultModel':
          return { currentSelection: () => ({ provider: 'fake-provider', model: 'fake-model' }) }
        case 'sessionTitle':
          return { rename: (_session, title) => titles.push(title) }
        case 'workspaceRegistry':
          return { create: async () => ({ attachSession: async (id) => { workspaceAttached.push(id) } }) }
        case 'commands':
          return { register(definition) { registeredCommands.push(definition); return () => {} } }
        case 'sessionPersistence':
          return { stat: async (id) => ({ header: { id, agentPreset: id === 'session-qq' ? 'standard' : 'super-sleepy-fish' } }) }
        case 'sessionQuery':
          return sessionQuery
        default:
          return undefined
      }
    },
    agents: {
      list: () => [...live.values()],
      get: (id) => live.get(id),
      create: async (options) => {
        const agent = createAgent(options.sessionId, {
          preset: options.meta?.agentPreset ?? null,
          scenario,
          emit: (event, payload) => ctx.emit(event, payload),
          inherited,
        })
        created.push({ agent, options })
        if (options.setup) await options.setup(agent.ctx, agent)
        live.set(agent.id, agent)
        return {
          agent,
          dispose: async () => {
            live.delete(agent.id)
            ctx.emit('agent/disposed', { agent })
          },
        }
      },
      resume: async (options) => {
        resumeCalls.push(options)
        const id = options.resumeSessionId
        if (live.has(id)) throw new Error('already live')
        const agent = createAgent(id, {
          preset: 'standard',
          scenario,
          emit: (event, payload) => ctx.emit(event, payload),
          inherited,
        })
        if (options.setup) await options.setup(agent.ctx, agent)
        live.set(id, agent)
        return {
          agent,
          dispose: async () => {
            live.delete(agent.id)
            ctx.emit('agent/disposed', { agent })
          },
        }
      },
    },
  }

  const runtime = new FishRuntime(ctx, {
    dataDir: dir,
    workspaceDir: path.join(dir, 'workspace'),
    timezone: TZ,
    tickIntervalSeconds: 3600,
    commandsEnabled: true,
    photoRoots: [dir],
    qqbotPrefsPath: prefsPath,
    bossOpenId: '',
    respectBossFocus: false,
    maxActivityMinutes: 20,
    ...safeFixedWindow(),
    ...config,
  })
  if (bossActivity !== null) runtime.bossActivity = bossActivity
  await runtime.start()
  return { ctx, runtime, dir, live, created, resumeCalls, mounted, workspaceAttached, titles, registeredCommands, prefsPath }
}

const autoFinish = async (agent, _message, tools) => {
  if (!textOf(_message).startsWith('【醒来了】')) return
  const finish = tools.get('fish_finish_activity')
  assert.ok(finish, 'autonomous fish agent should have fish_finish_activity')
  await finish.execute({ title: '单元测试的小记', summary: '这次醒来只做了一点点事。', alarmMinutes: 10 }, { signal: new AbortController().signal })
}

test('runtime wake cycle registers fish tools/prompt, hides risky tools, finishes and sleeps', async () => {
  const h = await makeHarness({ scenario: autoFinish })
  try {
    await waitFor(() => h.runtime.life.getStatus().phase === 'sleeping')
    assert.equal(h.created.length, 1)
    const { agent, options } = h.created[0]
    assert.equal(options.meta.agentPreset, 'super-sleepy-fish')
    assert.equal(options.agentOptions.provider, 'fake-provider')
    assert.equal(agent.records.sections.length, 1)
    assert.equal(agent.records.sections[0].complete, true)
    assert.match(agent.records.sections[0].text(), /你是「大肥鱼」/u)
    assert.match(agent.records.sections[0].text(), /大肥鱼/u)
    assert.ok(agent.records.tools.has('fish_finish_activity'))
    assert.ok(agent.records.tools.has('fish_notebook_write'))
    assert.ok(agent.records.tools.has('fish_check_boss_activity'))
    assert.ok(agent.records.tools.has('fish_headless_watch'))
    assert.ok(agent.records.tools.has('fish_read_dsh_chats'))
    assert.ok(!agent.records.tools.has('fish_go_to_sleep'))
    const allowFilter = agent.records.restrictions.find((filter) => Array.isArray(filter.allow))
    assert.ok(allowFilter, 'fish agents must get an inherited-tool allowlist')
    assert.deepEqual(allowFilter.allow, SAFE_INHERITED)
    for (const unsafe of ['cua_run_code', 'terminal_open', 'qqbot_send_file', 'bash', 'write', 'edit', 'apply_patch', 'plugin_manager']) {
      assert.ok(!allowFilter.allow.includes(unsafe), `${unsafe} must not be allowed`)
    }
    assert.equal(agent.records.relayMessages.length, 0)
    assert.deepEqual(h.mounted, ['super-sleepy-fish'])
    assert.equal(h.titles.length, 1)
    assert.match(h.titles[0], /^大肥鱼 · /u)
    assert.deepEqual(h.workspaceAttached, [agent.id])
    const notebook = await h.runtime.notebook.read()
    assert.match(notebook, /单元测试的小记/u)
    assert.match(notebook, /这次醒来只做了一点点事/u)
    const status = h.runtime.life.getStatus()
    assert.equal(status.sleepKind, 'alarm')
    assert.ok(status.wakeAt > Date.now() + 8 * 60_000)
    assert.equal(h.registeredCommands[0].name, 'fish')
  } finally {
    await h.runtime.dispose()
  }
})

test('runtime falls back to a notebook entry when fish forgets fish_finish_activity', async () => {
  const h = await makeHarness({ scenario: null })
  try {
    await waitFor(() => h.runtime.life.getStatus().phase === 'sleeping')
    const notebook = await h.runtime.notebook.read()
    assert.match(notebook, /醒来小记（自动记录）/u)
    assert.match(notebook, /发了会儿呆/u)
    assert.equal(h.runtime.life.getStatus().sleepKind, 'natural')
  } finally {
    await h.runtime.dispose()
  }
})

test('allowlist prunes safe tools absent from the current composition without failing activation', async () => {
  const inherited = ['read', 'read_image', 'glob', 'grep', 'web_search', 'web_fetch', 'skill', 'bash', 'write']
  const h = await makeHarness({ scenario: autoFinish, inherited })
  try {
    await waitFor(() => h.runtime.life.getStatus().phase === 'sleeping')
    const allow = h.created[0].agent.records.restrictions.find((filter) => Array.isArray(filter.allow))?.allow
    assert.deepEqual(allow, ['read', 'read_image', 'glob', 'grep', 'web_search', 'web_fetch', 'skill'])
    assert.ok(!allow.includes('cua_run_code'))
    assert.ok(!allow.includes('bash'))
    assert.ok(!allow.includes('write'))
  } finally {
    await h.runtime.dispose()
  }
})

test('overview snapshot and GET handler expose state, parsed notebook and timeline', async () => {
  const h = await makeHarness({ scenario: autoFinish })
  try {
    await waitFor(() => h.runtime.life.getStatus().phase === 'sleeping')
    const overview = await h.runtime.getOverview()
    assert.equal(overview.ok, true)
    assert.equal(overview.state.phase, 'sleeping')
    assert.equal(overview.state.fixedSleep.start.length, 5)
    assert.ok(overview.notebook.longTerm.length > 0)
    assert.equal(overview.notebook.diary.some((entry) => entry.title === '单元测试的小记'), true)
    assert.equal(overview.history.timeline.some((entry) => entry.kind === 'diary'), true)
    assert.equal(overview.history.timeline.some((entry) => entry.kind === 'wake'), true)
    assert.ok(overview.phone.text.length > 0)
    assert.equal(overview.phone.state, 'no-chat')
    assert.equal(overview.phone.enabled, true)
    h.runtime.life.state.proactiveDay = '2000-01-01'
    h.runtime.life.state.proactiveCount = 5
    const nextDayOverview = await h.runtime.getOverview()
    assert.equal(nextDayOverview.state.proactiveCount, 0, 'a stale day count must not show as today\'s proactive quota')

    const response = {
      headers: {},
      body: '',
      statusCode: 0,
      setHeader(key, value) { this.headers[key.toLowerCase()] = value },
      end(body) { this.body = body },
    }
    await h.runtime.handleOverviewRequest({ method: 'GET' }, response)
    assert.equal(response.statusCode, 200)
    assert.equal(response.headers['cache-control'], 'no-store')
    assert.equal(JSON.parse(response.body).ok, true)
    const bad = { ...response, headers: {}, body: '', statusCode: 0 }
    await h.runtime.handleOverviewRequest({ method: 'POST' }, bad)
    assert.equal(bad.statusCode, 405)
    assert.equal(bad.headers.allow, 'GET')
  } finally {
    await h.runtime.dispose()
  }
})

test('/fish status, adopt, pause and resume work through the command handler', async () => {
  const h = await makeHarness({ scenario: autoFinish })
  try {
    await waitFor(() => h.runtime.life.getStatus().phase === 'sleeping')
    const stranger = createAgent('session-normal', { preset: 'standard', inherited: ALL_INHERITED })
    h.live.set(stranger.id, stranger)
    const command = h.registeredCommands[0]
    let result = await command.handler({ rawInput: '', agent: stranger })
    assert.equal(result.kind, 'success')
    assert.match(result.text, /正在睡觉/u)
    assert.match(result.text, /记事本/u)

    result = await command.handler({ rawInput: 'adopt', agent: stranger })
    assert.equal(result.kind, 'success')
    assert.ok(stranger.records.tools.has('fish_notebook_read'))
    assert.ok(stranger.records.tools.has('fish_go_to_sleep'))
    assert.ok(!stranger.records.tools.has('fish_finish_activity'))
    assert.equal(stranger.records.sections[0].complete, true)
    assert.deepEqual(stranger.records.restrictions.find((filter) => Array.isArray(filter.allow))?.allow, SAFE_INHERITED)
    assert.ok(h.runtime.life.state.chatSessionIds.includes(stranger.id))

    result = await command.handler({ rawInput: 'pause', agent: stranger })
    assert.equal(result.kind, 'success')
    assert.equal(h.runtime.life.getStatus().phase, 'paused')
    result = await command.handler({ rawInput: 'resume', agent: stranger })
    assert.equal(result.kind, 'success')
    assert.notEqual(h.runtime.life.getStatus().phase, 'paused')

    result = await command.handler({ rawInput: 'help', agent: stranger })
    assert.match(result.text, /fish adopt/u)
    result = await command.handler({ rawInput: 'nonsense', agent: stranger })
    assert.equal(result.kind, 'error')
  } finally {
    await h.runtime.dispose()
  }
})

test('contactBoss resumes the QQBot session, relays the draft, and reserves proactive budget', async () => {
  const prefs = { sessionIds: { 'qqbot:123:c2c:BOSS': 'session-qq' } }
  const h = await makeHarness({ scenario: autoFinish, prefs })
  try {
    await waitFor(() => h.runtime.life.getStatus().phase === 'sleeping')
    const sent = await h.runtime.contactBoss('老大，我今天看到一只很像你的猫。', { fromAgentId: 'session-other' })
    assert.equal(sent.ok, true, JSON.stringify(sent))
    assert.equal(sent.state, 'handed_off')
    assert.equal(h.resumeCalls.length, 1)
    assert.equal(h.resumeCalls[0].resumeSessionId, 'session-qq')
    const qqAgent = h.live.get('session-qq')
    assert.ok(qqAgent, 'the QQ session should now be live')
    assert.equal(qqAgent.records.relayMessages.length, 1)
    assert.match(qqAgent.records.relayMessages[0], /老大，我今天看到一只很像你的猫/u)
    assert.ok(qqAgent.records.tools.has('fish_go_to_sleep'))
    assert.ok(!qqAgent.records.tools.has('fish_finish_activity'))
    assert.deepEqual(qqAgent.records.restrictions.find((filter) => Array.isArray(filter.allow))?.allow, QQ_AGENT_INHERITED)
    assert.equal(h.runtime.life.state.proactiveCount, 1)
    assert.match(await h.runtime.notebook.read(), /给老大发了条手机消息/u)

    const tooSoon = await h.runtime.contactBoss('再来一条', { fromAgentId: 'session-other' })
    assert.equal(tooSoon.ok, false)
    assert.match(tooSoon.error, /刚刚才找过老大/u)

    const direct = await h.runtime.contactBoss('直接说话', { fromAgentId: 'session-qq' })
    assert.equal(direct.ok, false)
    assert.match(direct.error, /直接回复/u)
    assert.equal(h.runtime.life.state.proactiveCount, 1)
  } finally {
    await h.runtime.dispose()
  }
})

test('a QQ user message adopts the QQ agent and wakes the fish for a chat, not an autonomous cycle', async () => {
  const prefs = { sessionIds: { 'qqbot:123:c2c:BOSS': 'session-qq' } }
  const h = await makeHarness({ scenario: autoFinish, prefs })
  try {
    await waitFor(() => h.runtime.life.getStatus().phase === 'sleeping')
    const qqAgent = createAgent('session-qq', { preset: 'standard', inherited: ALL_INHERITED })
    h.live.set('session-qq', qqAgent)
    h.ctx.emit('session/event', { header: { id: 'session-qq' }, id: 'session-qq' }, {
      type: 'user/message',
      data: { content: [{ type: 'text', text: '大肥鱼，醒醒' }], source: { kind: 'user' } },
    })
    await waitFor(() => h.runtime.life.getStatus().phase === 'awake')
    const status = h.runtime.life.getStatus()
    assert.equal(status.awakeReason, 'chat')
    assert.equal(status.activeCycle, null)
    assert.ok(qqAgent.records.tools.has('fish_notebook_read'))
    assert.ok(qqAgent.records.tools.has('fish_go_to_sleep'))
    assert.equal(qqAgent.records.sections[0].complete, true)
    assert.equal(h.created.length, 1, 'no new autonomous session should spawn for a chat wake')
  } finally {
    await h.runtime.dispose()
  }
})

test('a slow QQ relay times out as queued (not failed), keeps its budget, and stays internal', async () => {
  const prefs = { sessionIds: { 'qqbot:123:c2c:BOSS': 'session-qq' } }
  const scenario = async (_agent, message, tools) => {
    const text = textOf(message)
    if (text.startsWith('【醒来了】')) {
      await tools.get('fish_finish_activity').execute({ summary: '小睡之前醒了一下。' }, { signal: new AbortController().signal })
      return
    }
    if (text.startsWith('【大肥鱼的手机消息草稿】')) {
      return new Promise(() => {})
    }
  }
  const h = await makeHarness({ scenario, prefs })
  try {
    await waitFor(() => h.runtime.life.getStatus().phase === 'sleeping')
    h.runtime.config = { ...h.runtime.config, phoneDeliveryTimeoutMs: 30 }
    const sent = await h.runtime.contactBoss('这条会慢一点到。', { fromAgentId: 'session-other' })
    assert.equal(sent.ok, true)
    assert.equal(sent.state, 'queued')
    assert.match(sent.note, /可能还在发送或排队/u)
    assert.match(sent.note, /额度已经算上/u)
    assert.equal(h.runtime.life.state.proactiveCount, 1)
    assert.ok(h.runtime.internalRelayAgents.has('session-qq'))
    assert.equal(h.runtime.isChatBusy(), false, 'an internal relay is not an ongoing boss chat')
  } finally {
    await h.runtime.dispose()
  }
})

test('a timed-out or cancelled wake cycle writes a partial notebook entry instead of losing it', async () => {
  const blockScenario = async (agent, message) => {
    if (!textOf(message).startsWith('【醒来了】')) return
    agent.records.events.push({
      type: 'assistant/message',
      data: { message: { content: [{ type: 'text', text: '我刚刚看到一只很圆的猫，还没来得及写下来。' }] } },
    })
    await new Promise((resolve) => { agent.records.release = resolve })
  }
  const h = await makeHarness({ scenario: blockScenario })
  try {
    await waitFor(() => h.created.length === 1 && h.created[0].agent.records.events.length === 1)
    h.runtime.cancelActiveCycle('timeout')
    await waitFor(() => h.runtime.life.getStatus().phase === 'sleeping')
    const notebook = await h.runtime.notebook.read()
    assert.match(notebook, /被打断的小记/u)
    assert.match(notebook, /超时打断/u)
    assert.match(notebook, /我刚刚看到一只很圆的猫/u)
    assert.equal(h.runtime.life.getStatus().sleepKind, 'natural')
  } finally {
    await h.runtime.dispose()
  }
})

test('finishing with a shared message relays through QQ without waking the fish as a chat', async () => {
  const prefs = { sessionIds: { 'qqbot:123:c2c:BOSS': 'session-qq' } }
  const shareScenario = async (_agent, message, tools) => {
    if (!textOf(message).startsWith('【醒来了】')) return
    await tools.get('fish_finish_activity').execute({
      title: '分享一只很圆的猫',
      summary: '我看见一只很像老大的猫，想告诉他。',
      shareMessage: '老大，我刚刚看见一只猫，圆滚滚的，像你睡觉的时候。',
    }, { signal: new AbortController().signal })
  }
  const h = await makeHarness({ scenario: shareScenario, prefs })
  try {
    await waitFor(() => h.runtime.life.getStatus().phase === 'sleeping')
    const status = h.runtime.life.getStatus()
    assert.equal(status.sleepKind, 'natural')
    assert.equal(h.runtime.life.state.lastUserMessageAt, null, 'our own relay must not count as a boss chat message')
    assert.equal(h.runtime.life.state.proactiveCount, 1)
    assert.equal(h.resumeCalls.length, 1)
    const qqAgent = h.live.get('session-qq')
    assert.ok(qqAgent)
    assert.equal(qqAgent.records.relayMessages.length, 1)
    assert.match(qqAgent.records.relayMessages[0], /像你睡觉的时候/u)

    h.ctx.emit('session/event', { header: { id: 'session-qq' }, id: 'session-qq' }, {
      type: 'user/message',
      data: { source: { kind: 'plugin:super-sleepy-fish' }, content: [{ type: 'text', text: '内部草稿' }] },
    })
    await new Promise((resolve) => setTimeout(resolve, 15))
    assert.equal(h.runtime.life.getStatus().phase, 'sleeping')
    assert.equal(h.runtime.life.state.lastUserMessageAt, null)
  } finally {
    await h.runtime.dispose()
  }
})

test('fish_check_boss_activity reports a read-only working state and says not to disturb', async () => {
  const working = {
    supported: true,
    observedAt: Date.now(),
    idleSeconds: 12,
    foreground: { name: 'DeepSeek Harness', bundleId: 'com.deepseek.dsh', pid: 1 },
    category: 'working',
    canMessage: false,
    canOperateComputer: false,
    video: null,
  }
  let report = ''
  const activityScenario = async (_agent, message, tools) => {
    if (!textOf(message).startsWith('【醒来了】')) return
    const response = await tools.get('fish_check_boss_activity').execute({}, { signal: new AbortController().signal })
    report = response.text
    await tools.get('fish_finish_activity').execute({ summary: '老大在忙，我安安静静地待了一会儿。' }, { signal: new AbortController().signal })
  }
  const h = await makeHarness({
    scenario: activityScenario,
    bossActivity: { observe: async () => working },
    config: { respectBossFocus: true },
  })
  try {
    await waitFor(() => h.runtime.life.getStatus().phase === 'sleeping')
    assert.match(report, /老大正在用电脑工作/u)
    assert.match(report, /DeepSeek Harness/u)
    assert.match(report, /发送消息：不可以/u)
    assert.match(report, /只读感知/u)
    assert.match(report, /不要碰电脑/u)
    assert.match(report, /不要尝试操作电脑/u)
  } finally {
    await h.runtime.dispose()
  }
})

test('contactBoss blocks proactive messages while boss is working and does not spend quota', async () => {
  const prefs = { sessionIds: { 'qqbot:123:c2c:BOSS': 'session-qq' } }
  const working = {
    supported: true,
    observedAt: Date.now(),
    idleSeconds: 8,
    foreground: { name: 'ChatGPT', bundleId: 'com.openai.codex', pid: 1 },
    category: 'working',
    canMessage: false,
    canOperateComputer: false,
    video: null,
  }
  const h = await makeHarness({ scenario: autoFinish, prefs, config: { respectBossFocus: true } })
  try {
    await waitFor(() => h.runtime.life.getStatus().phase === 'sleeping')
    h.runtime.bossActivity = { observe: async () => working }
    h.runtime.bossActivityCache = null
    const blocked = await h.runtime.contactBoss('老大，记得喝口水呀。')
    assert.equal(blocked.ok, false)
    assert.match(blocked.error, /不要发消息打扰/u)
    assert.equal(h.runtime.life.state.proactiveCount ?? 0, 0, 'a blocked message must not consume the daily quota')

    h.runtime.bossActivity = {
      observe: async () => ({
        ...working,
        idleSeconds: 400,
        foreground: { name: 'Music', bundleId: 'com.apple.Music', pid: 2 },
        category: 'away',
        canMessage: true,
      }),
    }
    h.runtime.bossActivityCache = null
    const allowed = await h.runtime.contactBoss('老大，记得喝口水呀。')
    assert.equal(allowed.ok, true)
    assert.equal(h.runtime.life.state.proactiveCount, 1)
  } finally {
    await h.runtime.dispose()
  }
})

test('fish_read_dsh_chats reads boss history once per wake, excludes fish sessions, then makes the fish sleepy', async () => {
  const now = Date.now()
  const records = [
    { header: { id: 'boss-main', cwd: '/work/app', agentPreset: 'standard', isSeeded: false, delegationDepth: 0 } },
    { header: { id: 'fish-auto', cwd: '/fish/workspace', agentPreset: 'super-sleepy-fish', isSeeded: false, delegationDepth: 0 } },
    { header: { id: 'child', cwd: '/work/app', agentPreset: 'standard', isSeeded: true, delegationDepth: 0, parentSession: 'boss-main' } },
  ]
  const bossEvents = [
    { seq: 1, type: 'session/title', time: now - 3000, data: { title: '修插件的下午' } },
    { seq: 2, type: 'user/message', time: now - 2000, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '帮我把缓存层的测试修好' }] } },
    { seq: 3, type: 'assistant/message', time: now - 1900, data: { message: { content: [{ type: 'text', text: '修好了，测试也补上了。' }] } } },
    { seq: 4, type: 'user/message', time: now - 1000, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '晚上吃火锅' }] } },
  ]
  const fishEvents = [
    { seq: 1, type: 'user/message', time: now - 10, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '这是鱼自己的独处会话，不该被看到' }] } },
  ]
  const sessionQuery = {
    listSessions: async () => records,
    readSession: async (id) => {
      if (id === 'boss-main') return { session: { id }, events: bossEvents }
      if (id === 'fish-auto') return { session: { id }, events: fishEvents }
      throw new Error('unexpected session read')
    },
  }
  let chatText = ''
  let blockedSearch = ''
  let secondReadError = ''
  const chatScenario = async (_agent, message, tools) => {
    if (!textOf(message).startsWith('【醒来了】')) return
    const readChats = tools.get('fish_read_dsh_chats')
    const response = await readChats.execute({ count: 2 }, { signal: new AbortController().signal })
    chatText = response.text
    const blocked = await tools.get('fish_bilibili_search').execute({ query: '猫' }, { signal: new AbortController().signal })
    blockedSearch = blocked.text
    try {
      await readChats.execute({ count: 1 }, { signal: new AbortController().signal })
    } catch (error) {
      secondReadError = error instanceof Error ? error.message : String(error)
    }
    await tools.get('fish_finish_activity').execute({ title: '看完聊天记录就困了', summary: '老大今天很忙，我看完就困了。' }, { signal: new AbortController().signal })
  }
  const h = await makeHarness({ scenario: chatScenario, sessionQuery })
  try {
    await waitFor(() => h.runtime.life.getStatus().phase === 'sleeping')
    assert.match(chatText, /晚上吃火锅/u)
    assert.match(chatText, /帮我把缓存层的测试修好/u)
    assert.match(chatText, /修好了，测试也补上了/u)
    assert.match(chatText, /1～5 条就会犯困/u)
    assert.doesNotMatch(chatText, /这是鱼自己的独处会话/u)
    assert.match(blockedSearch, /困意已经看过来了/u)
    assert.match(secondReadError, /已经看过老大的 DSH 聊天记录/u)
    const history = await h.runtime.history.read(50)
    assert.ok(history.some((entry) => entry.type === 'read-chats' && /看了 2 条就犯困/u.test(entry.detail)))
    assert.equal(h.runtime.life.state.lastUserMessageAt, null, 'peeking at old messenger logs must not wake the fish as a chat')
  } finally {
    await h.runtime.dispose()
  }
})

function settingsResponse() {
  return {
    headers: {},
    body: '',
    statusCode: 0,
    setHeader(key, value) { this.headers[key.toLowerCase()] = value },
    end(body) { this.body = body },
  }
}

function settingsRequest(method, body, contentType) {
  const request = Readable.from(body === undefined ? [] : [body])
  request.method = method
  request.headers = contentType === undefined ? {} : { 'content-type': contentType }
  return request
}

test('settings API exposes defaults, saves persona/energy/activities, and rejects invalid requests', async () => {
  const h = await makeHarness({ scenario: autoFinish })
  try {
    await waitFor(() => h.runtime.life.getStatus().phase === 'sleeping')
    const getResponse = settingsResponse()
    await h.runtime.handleSettingsRequest(settingsRequest('GET'), getResponse)
    assert.equal(getResponse.statusCode, 200)
    const initial = JSON.parse(getResponse.body)
    assert.equal(initial.ok, true)
    assert.equal(initial.settings.energy, 30)
    assert.equal(initial.settings.personaPrompt, '')
    assert.equal(initial.activityIds.length, 6)
    assert.ok(initial.activityIds.includes('explore'))
    assert.ok(initial.activityIds.every((id) => initial.settings.activities[id] === true))
    assert.equal(initial.effects.chatIdleSeconds, 180)
    assert.equal(initial.energyBase.maxActivityMs, 1200000, 'the harness config sets maxActivityMinutes to 20')

    const postResponse = settingsResponse()
    await h.runtime.handleSettingsRequest(settingsRequest('POST', JSON.stringify({
      personaPrompt: '  说话软一点，偶尔加个“呀”。 \n',
      energy: 77,
      activities: { 'view-photos': false, 'watch-video': true },
    }), 'application/json; charset=utf-8'), postResponse)
    assert.equal(postResponse.statusCode, 200)
    const saved = JSON.parse(postResponse.body)
    assert.equal(saved.settings.personaPrompt, '说话软一点，偶尔加个“呀”。')
    assert.equal(saved.settings.energy, 77)
    assert.equal(saved.settings.activities['view-photos'], false)
    assert.equal(saved.settings.activities['watch-video'], true)
    assert.equal(saved.settings.activities['journal'], true, 'omitted switches stay as they were')
    assert.equal(h.runtime.currentSettings().energy, 77)
    assert.equal(h.runtime.isActivityEnabled('view-photos'), false)
    assert.ok(saved.effects.maxActivityMinutes > 15)
    const savedFile = JSON.parse(await fs.readFile(path.join(h.dir, 'settings.json'), 'utf8'))
    assert.equal(savedFile.energy, 77)
    assert.equal(savedFile.activities['view-photos'], false)

    const badEnergy = settingsResponse()
    await h.runtime.handleSettingsRequest(settingsRequest('POST', '{"energy":101}', 'application/json'), badEnergy)
    assert.equal(badEnergy.statusCode, 400)
    assert.equal(JSON.parse(badEnergy.body).code, 'invalid-energy')
    assert.equal(h.runtime.currentSettings().energy, 77, 'a rejected save must not change the live settings')

    const wrongType = settingsResponse()
    await h.runtime.handleSettingsRequest(settingsRequest('POST', '{"energy":10}', 'text/plain'), wrongType)
    assert.equal(wrongType.statusCode, 415)
    const badJson = settingsResponse()
    await h.runtime.handleSettingsRequest(settingsRequest('POST', '{oops', 'application/json'), badJson)
    assert.equal(badJson.statusCode, 400)
    assert.equal(JSON.parse(badJson.body).code, 'invalid-json')
    const badMethod = settingsResponse()
    await h.runtime.handleSettingsRequest(settingsRequest('DELETE'), badMethod)
    assert.equal(badMethod.statusCode, 405)
    assert.equal(badMethod.headers.allow, 'GET, POST')
  } finally {
    await h.runtime.dispose()
  }
})

test('custom global persona is appended and disabled activities block their tools and prompt entries', async () => {
  let blockedSearch = ''
  let allowedPhotos = ''
  let blockedJournal = ''
  const scenario = async (_agent, message, tools) => {
    if (!textOf(message).startsWith('【醒来了】')) return
    const ctx = { signal: new AbortController().signal }
    blockedSearch = (await tools.get('fish_bilibili_search').execute({ query: '猫' }, ctx)).text
    allowedPhotos = (await tools.get('fish_photos_pick').execute({ count: 1 }, ctx)).text
    blockedJournal = (await tools.get('fish_notebook_write').execute({ section: 'life', text: '这段随想不应该被写进去。', title: '被关掉的随想' }, ctx)).text
    await tools.get('fish_finish_activity').execute({ summary: '今天关掉了视频和写随想，只安静休息。' }, ctx)
  }
  const h = await makeHarness({
    scenario,
    settings: {
      personaPrompt: '你是老大心里最柔软的糖。',
      energy: 42,
      activities: {
        'watch-video': false,
        'journal': false,
        'contact-boss': false,
        'explore': false,
      },
    },
  })
  try {
    await waitFor(() => h.runtime.life.getStatus().phase === 'sleeping')
    const prompt = h.created[0].agent.records.sections[0].text()
    assert.match(prompt, /老大的全局人格设定/u)
    assert.match(prompt, /你是老大心里最柔软的糖/u)
    assert.match(prompt, /精力值 42\/100/u)
    assert.match(prompt, /被老大关掉的活动：看视频、写随想 \/ 补记事本、主动找老大 \/ 分享、其它小探索/u)
    assert.match(blockedSearch, /关掉了/u)
    assert.match(blockedSearch, /看视频/u)
    assert.doesNotMatch(allowedPhotos, /关掉了/u, 'an enabled activity should still be permitted')
    assert.match(blockedJournal, /关掉了/u)
    const notebook = await h.runtime.notebook.read()
    assert.doesNotMatch(notebook, /这段随想不应该被写进去/u)
    assert.match(notebook, /今天关掉了视频和写随想/u, 'fish_finish_activity still writes its bedtime summary')
    const allow = h.created[0].agent.records.restrictions.find((filter) => Array.isArray(filter.allow))?.allow
    assert.deepEqual(allow, ['read_image', 'skill'], 'explore off removes web/file-reading tools from new fish agents')
    const blockedContact = await h.runtime.contactBoss('提醒一下喝水')
    assert.equal(blockedContact.ok, false)
    assert.match(blockedContact.error, /关掉了/u)
  } finally {
    await h.runtime.dispose()
  }
})

test('runtime at energy 0 sleeps instead of opening an autonomous wake cycle', async () => {
  const h = await makeHarness({ scenario: autoFinish, settings: { energy: 0 } })
  try {
    await waitFor(() => h.runtime.life.getStatus().phase === 'sleeping')
    assert.equal(h.created.length, 0)
    assert.equal(h.runtime.life.getStatus().energy, 0)
    const overview = await h.runtime.getOverview()
    assert.equal(overview.state.energy, 0)
    assert.equal(overview.state.maxActivityMinutes, 0)
    assert.equal(overview.state.idleSleepDelayMinutes, 0)
  } finally {
    await h.runtime.dispose()
  }
})

test('a viewed photo is tracked with its full path, appended to the notebook, and served for preview', async () => {
  const photoDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fish-photo-live-'))
  const photoPath = path.join(photoDir, '一张 有空格的照片.jpg')
  await fs.writeFile(photoPath, Buffer.from([0xff, 0xd8, 0xff, 0xd9]))
  let release
  const gate = new Promise((resolve) => { release = resolve })
  let entered
  const started = new Promise((resolve) => { entered = resolve })
  const scenario = async (_agent, message, tools) => {
    if (!textOf(message).startsWith('【醒来了】')) return
    entered()
    await gate
    await tools.get('fish_finish_activity').execute({ summary: '看到一张很好看的照片。' }, { signal: new AbortController().signal })
  }
  const h = await makeHarness({ scenario, config: { photoRoots: [photoDir] } })
  try {
    await started
    assert.ok(h.created[0].agent.records.tools.has('fish_send_photo'))
    const active = h.runtime.activeCycle
    assert.ok(active)
    assert.equal(active.photoViews.size, 0)
    const event = {
      type: 'tool/call', time: Date.now(), data: { name: 'read_image', arguments: JSON.stringify({ file_path: photoPath }) },
    }
    h.ctx.emit('session/event', { header: { id: active.sessionId } }, event)
    h.ctx.emit('session/event', { header: { id: active.sessionId } }, event)
    await waitFor(async () => (await h.runtime.history.read(50)).some((entry) => entry.type === 'photo'))
    await new Promise((resolve) => setTimeout(resolve, 25))
    const photoEvents = (await h.runtime.history.read(50)).filter((entry) => entry.type === 'photo')
    assert.equal(photoEvents.length, 1, 'the same photo read twice is recorded once per wake')
    assert.equal(photoEvents[0].detail, photoPath)
    release()
    await waitFor(() => h.runtime.life.getStatus().phase === 'sleeping')
    const notebook = await h.runtime.notebook.read()
    assert.match(notebook, /看到一张很好看的照片/u)
    assert.ok(notebook.includes(photoPath))
    assert.match(notebook, /看过的照片：/u)
    const overview = await h.runtime.getOverview()
    const lastDiary = overview.notebook.diary.at(-1)
    assert.ok(lastDiary.photos.includes(photoPath))
    const diaryEvent = overview.history.timeline.find((entry) => entry.kind === 'diary')
    assert.ok(diaryEvent.photos.includes(photoPath))
    const photoEvent = overview.history.timeline.find((entry) => entry.kind === 'photo')
    assert.deepEqual(photoEvent.photos, [photoPath])

    const allowed = settingsResponse()
    await h.runtime.handlePhotoRequest({
      method: 'GET', url: `/super-sleepy-fish/api/photo?path=${encodeURIComponent(photoPath)}`,
    }, allowed)
    assert.equal(allowed.statusCode, 200)
    assert.equal(allowed.headers['content-type'], 'image/jpeg')
    assert.equal(allowed.headers['cache-control'], 'private, max-age=60')
    assert.deepEqual(Buffer.from(allowed.body), Buffer.from([0xff, 0xd8, 0xff, 0xd9]))

    const forbidden = settingsResponse()
    const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'fish-photo-outside-'))
    try {
      const outsideFile = path.join(outside, 'secret.jpeg')
      await fs.writeFile(outsideFile, 'secret')
      await h.runtime.handlePhotoRequest({
        method: 'GET', url: `/super-sleepy-fish/api/photo?path=${encodeURIComponent(outsideFile)}`,
      }, forbidden)
      assert.equal(forbidden.statusCode, 403)
      const wrongMethod = settingsResponse()
      await h.runtime.handlePhotoRequest({ method: 'POST', url: '/super-sleepy-fish/api/photo' }, wrongMethod)
      assert.equal(wrongMethod.statusCode, 405)
    } finally {
      await fs.rm(outside, { recursive: true, force: true })
    }
  } finally {
    await h.runtime.dispose()
    await fs.rm(photoDir, { recursive: true, force: true })
  }
})

test('sendPhotosToBoss stages viewed photos for QQ, respects limits, and cleans up', async () => {
  const photoDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fish-photo-send-'))
  const photoPath = path.join(photoDir, '圆滚滚的猫.jpg')
  await fs.writeFile(photoPath, 'fake-jpg')
  const prefs = { sessionIds: { 'qqbot:123:c2c:BOSS': 'session-qq' } }
  let relayPrompt = ''
  const relayScenario = async (_agent, message) => {
    const text = textOf(message)
    if (text.startsWith('【大肥鱼的手机照片草稿】')) relayPrompt = text
  }
  const h = await makeHarness({
    scenario: relayScenario,
    prefs,
    config: { photoRoots: [photoDir], energy: 0 },
  })
  try {
    await waitFor(() => h.runtime.life.getStatus().phase === 'sleeping')
    h.runtime.photoStagingDir = path.join(h.dir, 'qq-media')

    const wrongPhoto = await h.runtime.sendPhotosToBoss([photoPath], '没看过', { allowedPaths: [] })
    assert.equal(wrongPhoto.ok, false)
    assert.match(wrongPhoto.error, /只能发送这次清醒里/u)
    assert.equal(h.runtime.life.state.proactiveCount ?? 0, 0)

    const sent = await h.runtime.sendPhotosToBoss([photoPath], '老大，这张像你睡觉的样子。', { allowedPaths: [photoPath] })
    assert.equal(sent.ok, true, JSON.stringify(sent))
    assert.equal(sent.state, 'handed_off')
    assert.equal(h.resumeCalls.length, 1)
    const qqAgent = h.live.get('session-qq')
    assert.ok(qqAgent)
    assert.equal(qqAgent.records.restrictions.find((filter) => Array.isArray(filter.allow))?.allow.includes('qqbot_send_file'), true)
    assert.match(relayPrompt, /大肥鱼的手机照片草稿/u)
    assert.match(relayPrompt, /qqbot_send_file/u)
    assert.match(relayPrompt, /老大，这张像你睡觉的样子。/u)
    assert.match(relayPrompt, /fish-[0-9a-f-]+-圆滚滚的猫\.jpg/u)
    assert.equal(h.runtime.life.state.proactiveCount, 1)
    assert.deepEqual(await fs.readdir(h.runtime.photoStagingDir), [], 'staged copies are removed after the QQ relay finishes')
    const history = await h.runtime.history.read(30)
    assert.ok(history.some((entry) => entry.type === 'message' && entry.title === '给老大发了照片'))

    await h.runtime.settingsStore.savePatch({ activities: { 'contact-boss': false } })
    const disabled = await h.runtime.sendPhotosToBoss([photoPath], '', { allowedPaths: [photoPath] })
    assert.equal(disabled.ok, false)
    assert.match(disabled.error, /关掉了/u)
    assert.equal(h.runtime.life.state.proactiveCount, 1, 'a blocked photo send must not consume quota')
  } finally {
    await h.runtime.dispose()
    await fs.rm(photoDir, { recursive: true, force: true })
  }
})
