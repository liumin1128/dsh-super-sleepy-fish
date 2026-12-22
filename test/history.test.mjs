import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { HistoryLog } from '../lib/history.js'

async function tempHistory(options = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fish-history-'))
  return { dir, history: new HistoryLog(path.join(dir, 'history.jsonl'), options) }
}

test('history appends compact JSONL and reads newest first', async () => {
  const { history } = await tempHistory()
  await history.init()
  await history.append({ type: 'wake', title: '醒来了', detail: '自然醒', at: 1000 })
  await history.append({ type: 'chat', title: '老大来消息了', detail: '陪聊', at: 2000 })
  const rows = await history.read(10)
  assert.deepEqual(rows.map((row) => row.title), ['老大来消息了', '醒来了'])
  const raw = await fs.readFile(history.filePath, 'utf8')
  assert.equal(raw.trim().split('\n').length, 2)
  assert.deepEqual(JSON.parse(raw.trim().split('\n')[0]), { at: 1000, type: 'wake', title: '醒来了', detail: '自然醒' })
})

test('history keeps only the newest entries once it exceeds the cap and skips broken lines', async () => {
  const { history } = await tempHistory({ maxEntries: 3 })
  await history.init()
  for (let i = 0; i < 8; i += 1) {
    await history.append({ type: 'event', title: `事件 ${i}`, at: 1000 + i })
  }
  let rows = await history.read(100)
  assert.ok(rows.length >= 3 && rows.length <= 5)
  assert.deepEqual(rows.slice(0, 3).map((row) => row.title), ['事件 7', '事件 6', '事件 5'])
  await fs.appendFile(history.filePath, 'not json at all\n')
  await history.append({ type: 'event', title: '还有一条', at: 9000 })
  rows = await history.read(100)
  assert.equal(rows[0].title, '还有一条')
  assert.equal(rows.length, 3)
})

test('history read handles missing files and zero limits', async () => {
  const { history } = await tempHistory()
  assert.deepEqual(await history.read(10), [])
  assert.deepEqual(await history.read(0), [])
})
