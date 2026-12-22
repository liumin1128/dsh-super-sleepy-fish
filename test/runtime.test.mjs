import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { FishRuntime } from '../index.js'
import { getZonedParts } from '../lib/time.js'

const TZ = 'Asia/Shanghai'
const SAFE_INHERITED = ['read', 'read_image', 'glob', 'grep', 'web_search', 'web_fetch', 'skill', 'cua_run_code']
const ALL_INHERITED = [
  ...SAFE_INHERITED,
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

async function makeHarness({ scenario, prefs = null, initialAgents = [], inherited = ALL_INHERITED } = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fish-runtime-'))
  await fs.mkdir(path.join(dir, 'workspace'), { recursive: true })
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
    maxActivityMinutes: 20,
    ...safeFixedWindow(),
  })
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
    assert.ok(!agent.records.tools.has('fish_go_to_sleep'))
    const allowFilter = agent.records.restrictions.find((filter) => Array.isArray(filter.allow))
    assert.ok(allowFilter, 'fish agents must get an inherited-tool allowlist')
    assert.deepEqual(allowFilter.allow, SAFE_INHERITED)
    for (const unsafe of ['terminal_open', 'qqbot_send_file', 'bash', 'write', 'edit', 'apply_patch', 'plugin_manager']) {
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
    assert.deepEqual(qqAgent.records.restrictions.find((filter) => Array.isArray(filter.allow))?.allow, SAFE_INHERITED)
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
