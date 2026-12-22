import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Notebook, parseNotebookSections } from '../lib/notebook.js'
import { normalizeConfig } from '../lib/config.js'

async function tempNotebook(overrides = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fish-notebook-'))
  const notebook = new Notebook({
    filePath: path.join(dir, 'notebook.md'),
    archivePath: path.join(dir, 'notebook-archive.md'),
    timeZone: 'Asia/Shanghai',
    archiveAtChars: 2600,
    keepChars: 1200,
    ...overrides,
  })
  await notebook.init()
  return { dir, notebook }
}

test('notebook initializes a human-readable shared file and appends timestamped entries', async () => {
  const { notebook } = await tempNotebook()
  const initial = await notebook.read()
  assert.match(initial, /^# 大肥鱼的记事本/u)
  assert.match(initial, /长期记忆/u)
  assert.match(initial, /生活记录/u)
  await notebook.appendLifeEntry({ title: '第一次醒来', summary: '窗外很安静，我又想睡了。', at: Date.parse('2026-12-22T08:30:00Z') })
  const text = await notebook.read()
  assert.match(text, /### 2026-12-22 16:30 · 第一次醒来/u)
  assert.match(text, /窗外很安静/u)
  assert.match(text, /老大/u)
})

test('long-term memory stays in its own section, and search covers both files', async () => {
  const { notebook } = await tempNotebook()
  await notebook.addLongTerm('老大喜欢在晚上散步。', Date.parse('2026-12-22T08:30:00Z'))
  await notebook.appendLifeEntry({ title: '散步', summary: '老大说晚风很舒服。', at: Date.parse('2026-12-22T08:31:00Z') })
  let text = await notebook.read()
  assert.match(text, /长期记忆[\s\S]*2026-12-22 · 老大喜欢在晚上散步/u)
  const lifePart = text.slice(text.indexOf('## 生活记录'))
  assert.doesNotMatch(lifePart, /晚上散步/u)
  assert.match(await notebook.search('晚风'), /\[记事本 · 生活记录 · 2026-12-22 16:31 · 散步\] 老大说晚风很舒服/u)
  assert.match(await notebook.search('晚上散步'), /长期记忆/u)
})

test('old entries are archived intact when the notebook gets long', async () => {
  const { notebook } = await tempNotebook({ archiveAtChars: 1000, keepChars: 700 })
  for (let i = 0; i < 8; i += 1) {
    await notebook.appendLifeEntry({ title: `小事 ${i}`, summary: `第 ${i} 次醒来，记事本又被翻了一页。`.repeat(6), at: Date.parse('2026-12-22T09:00:00Z') + i * 60000 })
  }
  const live = await notebook.read()
  const archived = await notebook.readArchive()
  assert.ok(archived.includes('小事 0'))
  assert.ok(archived.includes('# 大肥鱼的旧日记录'))
  assert.ok(live.includes('小事 7'))
  assert.ok(live.indexOf('小事 0') < 0)
  assert.ok(live.length < 1000)
  assert.match((await notebook.readForPromptSync(12000)), /小事 7/u)
})

test('bounded prompt view keeps long-term memory and newest entries', async () => {
  const { notebook } = await tempNotebook({ archiveAtChars: 100000, keepChars: 50000 })
  await notebook.addLongTerm('最重要的事：好好睡觉。', Date.parse('2026-12-22T08:00:00Z'))
  for (let i = 0; i < 20; i += 1) {
    await notebook.appendLifeEntry({ title: `长篇 ${i}`, summary: `第 ${i} 段内容。`.repeat(15), at: Date.parse('2026-12-22T09:00:00Z') + i * 60000 })
  }
  const view = notebook.readForPromptSync(700)
  assert.ok(view.length <= 820, `view too long: ${view.length}`)
  assert.match(view, /好好睡觉/u)
  assert.match(view, /长篇 19/u)
  assert.doesNotMatch(view, /长篇 0/u)
})

test('write helpers reject empty long-term memory and missing search queries', async () => {
  const { notebook } = await tempNotebook()
  await assert.rejects(() => notebook.addLongTerm('  '), /不能为空/u)
  await assert.rejects(() => notebook.search('   '), /不能为空/u)
  assert.match(await notebook.readArchiveBounded(), /还没有内容/u)
})

test('normalize config feeds notebook limits', () => {
  const config = normalizeConfig({ timezone: 'Asia/Shanghai', dataDir: '/tmp/fish-config-test', notebookPromptChars: 2000, notebookArchiveAtChars: 5000, notebookKeepChars: 3000 }, {})
  assert.equal(config.notebookPromptChars, 2000)
  assert.equal(config.notebookArchiveAtChars, 5000)
  assert.equal(config.notebookKeepChars, 3000)
})

test('parseNotebookSections extracts long-term bullets and diary entries with sortable epochs', async () => {
  const { notebook } = await tempNotebook()
  const photoPath = '/Users/example/Pictures/Photos Library.photoslibrary/originals/00/photo.jpeg'
  await notebook.addLongTerm('老大喜欢在晚上散步。', Date.parse('2026-12-22T08:30:00Z'))
  await notebook.appendLifeEntry({ title: '第一次醒来', summary: '窗边很安静。\n\n又眯了一会儿。', at: Date.parse('2026-12-22T08:31:00Z') })
  await notebook.appendLifeEntry({ title: '第二次醒来', summary: `翻了两张照片。\n\n看过的照片：\n- ${photoPath}`, at: Date.parse('2026-12-22T08:45:00Z') })
  const parsed = parseNotebookSections(await notebook.read(), 'Asia/Shanghai')
  assert.equal(parsed.longTerm.length, 2)
  assert.match(parsed.longTerm[1], /老大喜欢在晚上散步/u)
  assert.equal(parsed.diary.length, 2)
  assert.equal(parsed.diary[0].title, '第一次醒来')
  assert.equal(parsed.diary[0].timeText, '2026-12-22 16:31')
  assert.equal(parsed.diary[0].at, Date.parse('2026-12-22T08:31:00Z'))
  assert.equal(parsed.diary[0].summary, '窗边很安静。\n\n又眯了一会儿。')
  assert.equal(parsed.diary[1].title, '第二次醒来')
  assert.ok(parsed.diary[1].at > parsed.diary[0].at)
  assert.deepEqual(parsed.diary[0].photos, [])
  assert.deepEqual(parsed.diary[1].photos, [photoPath])
})

test('parseNotebookSections returns empty collections for an empty or unfamiliar text', () => {
  assert.deepEqual(parseNotebookSections('', 'Asia/Shanghai'), { longTerm: [], diary: [] })
  const parsed = parseNotebookSections('## 生活记录\n\n### 2026-12-22 16:30 · 没有时区的标题\n\n随意的话。', 'Asia/Shanghai')
  assert.equal(parsed.diary.length, 1)
  assert.equal(parsed.diary[0].title, '没有时区的标题')
})
