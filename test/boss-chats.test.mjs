import test from 'node:test'
import assert from 'node:assert/strict'
import {
  collectRecentBossChats,
  extractBossChatEntries,
  formatBossChatsText,
  selectBossSessionRecords,
} from '../lib/boss-chats.js'

const records = [
  { header: { id: 'boss-main', cwd: '/work/app', agentPreset: 'standard', isSeeded: false, delegationDepth: 0 } },
  { header: { id: 'boss-other', cwd: '/work/docs', agentPreset: 'standard', isSeeded: false, delegationDepth: 0 } },
  { header: { id: 'fish-auto', cwd: '/fish/workspace', agentPreset: 'super-sleepy-fish', isSeeded: false, delegationDepth: 0 } },
  { header: { id: 'fish-same-cwd', cwd: '/fish/workspace', agentPreset: 'standard', isSeeded: false, delegationDepth: 0 } },
  { header: { id: 'fish-preset', cwd: '/work/app', agentPreset: 'super-sleepy-fish', isSeeded: false, delegationDepth: 0 } },
  { header: { id: 'child', cwd: '/work/app', agentPreset: 'standard', isSeeded: true, delegationDepth: 0, parentSession: 'boss-main' } },
  { header: { id: 'delegated', cwd: '/work/app', agentPreset: 'standard', isSeeded: false, delegationDepth: 1 } },
]

test('selectBossSessionRecords removes fish sessions and child/delegated sessions', () => {
  const selected = selectBossSessionRecords(records, { fishPresetId: 'super-sleepy-fish', workspaceDir: '/fish/workspace' })
  assert.deepEqual(selected.map((record) => record.header.id), ['boss-main', 'boss-other'])
})

test('extractBossChatEntries keeps human messages and the final assistant reply', () => {
  const events = [
    { seq: 1, type: 'session/title', time: 100, data: { title: '旧标题' } },
    { seq: 2, type: 'user/message', time: 200, data: { source: { kind: 'runtime-context' }, content: [{ type: 'text', text: '上下文', }] } },
    { seq: 3, type: 'user/message', time: 300000, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '帮我看一下这个报错\n顺便修一下测试' }] } },
    { seq: 4, type: 'assistant/message', time: 400, data: { message: { content: [{ type: 'reasoning', text: '思考内容不应出现' }, { type: 'text', text: '好的，我先检查日志。' }] } } },
    { seq: 5, type: 'assistant/message', time: 500, data: { message: { content: [{ type: 'text', text: '问题在缓存层，已经修好并补了测试。' }] } } },
    { seq: 6, type: 'user/message', time: 600000, data: { source: { kind: 'plugin:super-sleepy-fish' }, content: [{ type: 'text', text: '内部消息不应出现' }] } },
    { seq: 7, type: 'session/title', time: 700, data: { title: '修缓存层的问题' } },
    { seq: 8, type: 'user/message', time: 800000, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '谢谢，晚上吃什么？' }] } },
  ]
  const entries = extractBossChatEntries(events, { sessionId: 'boss-main', timeZone: 'Asia/Shanghai' })
  assert.equal(entries.length, 2)
  assert.equal(entries[0].userText, '帮我看一下这个报错 顺便修一下测试')
  assert.equal(entries[0].assistantText, '问题在缓存层，已经修好并补了测试。')
  assert.equal(entries[0].timeText, '1970-01-01 08:05')
  assert.equal(entries[0].sessionTitle, '修缓存层的问题')
  assert.doesNotMatch(JSON.stringify(entries), /思考内容|内部消息|上下文/u)
  assert.equal(entries[1].assistantText, '')
  assert.equal(formatBossChatsText(entries, { timeZone: 'Asia/Shanghai' }).includes('困意爬上来了'), true)
})

test('collectRecentBossChats sorts newest messages across main sessions and respects 1–5', async () => {
  const logs = {
    'boss-main': [
      { type: 'user/message', time: 1000, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '早上好' }] } },
      { type: 'user/message', time: 5000, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '刚才在修插件' }] } },
    ],
    'boss-other': [
      { type: 'user/message', time: 200, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '更早的一条' }] } },
      { type: 'user/message', time: 400, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '又一条更早的' }] } },
      { type: 'user/message', time: 3000, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '看看这张图' }] } },
      { type: 'user/message', time: 7000, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '晚上吃火锅' }] } },
    ],
    'fish-auto': [
      { type: 'user/message', time: 9999, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '这是鱼自己的消息' }] } },
    ],
  }
  const readSession = async (id) => ({ session: { id }, events: logs[id] ?? [] })
  const entries = await collectRecentBossChats({
    records,
    readSession,
    fishPresetId: 'super-sleepy-fish',
    workspaceDir: '/fish/workspace',
    count: 2,
    timeZone: 'Asia/Shanghai',
  })
  assert.deepEqual(entries.map((entry) => entry.userText), ['晚上吃火锅', '刚才在修插件'])
  const capped = await collectRecentBossChats({
    records, readSession, fishPresetId: 'super-sleepy-fish', workspaceDir: '/fish/workspace', count: 99,
  })
  assert.equal(capped.length, 5)
  assert.equal(formatBossChatsText([]).includes('暂时没有可看的对话'), true)
})

test('a broken session read is skipped instead of failing the whole peek', async () => {
  const entries = await collectRecentBossChats({
    records,
    readSession: async (id) => {
      if (id === 'boss-main') throw new Error('corrupt log')
      return {
        session: { id },
        events: [{ type: 'user/message', time: 2000, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '另一个会话' }] } }],
      }
    },
    fishPresetId: 'super-sleepy-fish',
    workspaceDir: '/fish/workspace',
    count: 3,
  })
  assert.equal(entries.length, 1)
  assert.equal(entries[0].sessionId, 'boss-other')
})
