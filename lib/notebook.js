import fs from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { epochForZoned, formatLocal, zonedDayKey } from './time.js'
import { extractPhotoPaths } from './photos.js'

const INITIAL = [
  '# 大肥鱼的记事本',
  '',
  '> 这是大肥鱼所有会话共享的长期记忆。每次醒来先读它，睡觉前把值得记住的事写回来。',
  '',
  '## 长期记忆',
  '<!-- fish:longterm:start -->',
  '- 我是大肥鱼，最喜欢睡觉。老大是我最亲近、最信任的人。',
  '<!-- fish:longterm:end -->',
  '',
  '## 生活记录',
  '',
].join('\n')

const ARCHIVE_HEADER = [
  '# 大肥鱼的旧日记录',
  '',
  '> 更早的生活记录被整理到了这里。它们没有消失，只是记事本太厚啦。',
  '',
  '',
].join('\n')

const LIFE_HEADER = '## 生活记录'

/**
 * Parse the human-readable notebook into UI-friendly long-term bullets and
 * diary entries. The returned epoch values sort entries and timeline events.
 */
export function parseNotebookSections(text, timeZone) {
  const source = String(text ?? '')
  const longTerm = []
  let longBody = ''
  const longStart = source.indexOf('<!-- fish:longterm:start -->')
  const longEnd = source.indexOf('<!-- fish:longterm:end -->')
  if (longStart >= 0 && longEnd > longStart) {
    longBody = source.slice(longStart + '<!-- fish:longterm:start -->'.length, longEnd)
  } else {
    const section = source.indexOf('## 长期记忆')
    if (section >= 0) {
      const bodyStart = source.indexOf('\n', section)
      const next = source.indexOf('\n## ', bodyStart)
      longBody = bodyStart >= 0 ? source.slice(bodyStart, next >= 0 ? next : undefined) : ''
    }
  }
  for (const line of longBody.split('\n')) {
    const trimmed = line.trim()
    if (trimmed.startsWith('- ')) longTerm.push(trimmed.slice(2).trim())
  }

  const diary = []
  const lifeIndex = source.indexOf(LIFE_HEADER)
  if (lifeIndex >= 0) {
    let current = null
    const flush = () => {
      if (current === null) return
      const summary = current.summaryLines.join('\n').trim()
      diary.push({
        at: current.at,
        timeText: current.timeText,
        title: current.title,
        summary,
        photos: extractPhotoPaths(summary),
      })
      current = null
    }
    for (const line of source.slice(lifeIndex + LIFE_HEADER.length).split('\n')) {
      const match = /^###\s+(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})\s*·\s*(.+?)\s*$/u.exec(line)
      if (match !== null) {
        flush()
        const parts = {
          year: Number(match[1]),
          month: Number(match[2]),
          day: Number(match[3]),
          hour: Number(match[4]),
          minute: Number(match[5]),
        }
        let at = NaN
        try {
          at = epochForZoned(parts, timeZone)
        } catch {
          // A malformed heading still shows its title and text, just without a timestamp.
        }
        current = {
          at,
          timeText: `${match[1]}-${match[2]}-${match[3]} ${match[4]}:${match[5]}`,
          title: match[6].trim(),
          summaryLines: [],
        }
      } else if (current !== null) {
        current.summaryLines.push(line)
      }
    }
    flush()
  }
  return { longTerm, diary }
}

function entryBlock(ms, timeZone, title, summary) {
  const safeTitle = String(title ?? '').replace(/[\r\n]+/gu, ' ').trim() || '随手记'
  const safeSummary = String(summary ?? '').trim()
  return `### ${formatLocal(ms, timeZone)} · ${safeTitle}\n\n${safeSummary}\n`
}

function splitLifeEntries(content) {
  const marker = `\n${LIFE_HEADER}\n`
  const index = content.indexOf(marker)
  if (index < 0) return { head: content.trimEnd(), header: LIFE_HEADER, entries: [] }
  const head = content.slice(0, index).trimEnd()
  const body = content.slice(index + marker.length).trim()
  const entries = body === '' ? [] : body.split(/\n(?=### )/u).map((part) => part.trim()).filter(Boolean)
  return { head, header: LIFE_HEADER, entries }
}

function joinNotebook(head, entries) {
  return `${head.trimEnd()}\n\n${LIFE_HEADER}\n\n${entries.join('\n\n')}${entries.length > 0 ? '\n' : ''}`
}

/**
 * File-backed, human-readable shared memory. Every mutation is serialized and
 * uses write-to-temp + rename so a crash never leaves a half-written diary.
 */
export class Notebook {
  constructor({ filePath, archivePath, timeZone, archiveAtChars = 50000, keepChars = 30000 }) {
    this.filePath = filePath
    this.archivePath = archivePath
    this.timeZone = timeZone
    this.archiveAtChars = archiveAtChars
    this.keepChars = keepChars
    this._queue = Promise.resolve()
  }

  _enqueue(task) {
    const run = this._queue.then(task, task)
    this._queue = run.catch(() => {})
    return run
  }

  async init() {
    await this._enqueue(async () => {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true })
      try {
        await fs.access(this.filePath)
      } catch {
        await this._write(this.filePath, INITIAL)
      }
    })
  }

  async _write(filePath, content) {
    const tmp = `${filePath}.${process.pid}.${randomUUID()}.tmp`
    await fs.writeFile(tmp, content.endsWith('\n') ? content : `${content}\n`, { encoding: 'utf8', mode: 0o600 })
    await fs.rename(tmp, filePath)
  }

  async _read(filePath) {
    try {
      return await fs.readFile(filePath, 'utf8')
    } catch (error) {
      if (error?.code === 'ENOENT') return ''
      throw error
    }
  }

  async read() {
    return this._read(this.filePath)
  }

  async readArchive() {
    return this._read(this.archivePath)
  }

  _readSync() {
    try {
      return readFileSync(this.filePath, 'utf8')
    } catch (error) {
      if (error?.code === 'ENOENT') return INITIAL
      throw error
    }
  }

  /**
   * Bounded notebook view for the system prompt. It keeps the long-term section
   * and the newest entries; older entries remain in the live file for the read tool.
   */
  readForPromptSync(maxChars = 12000) {
    const content = this._readSync()
    if (content.length <= maxChars) return content.trimEnd()
    const { head, entries } = splitLifeEntries(content)
    const headBudget = Math.max(200, Math.min(head.length, Math.floor(maxChars * 0.45)))
    const headTruncated = head.length > headBudget
    const renderedHead = headTruncated ? `${head.slice(0, headBudget - 34).trimEnd()}\n…（长期记忆很长，后面省略）` : head
    const notice = `\n\n${LIFE_HEADER}\n\n…（更早的生活记录还在记事本里，可以用 fish_notebook_read 查看）\n\n`
    let budget = Math.max(100, maxChars - renderedHead.length - notice.length)
    const kept = []
    let used = 0
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const entry = entries[i]
      const cost = entry.length + (kept.length > 0 ? 2 : 0)
      if (kept.length === 0 && cost > budget) {
        kept.unshift(entry.slice(-budget))
        used = budget
        break
      }
      if (used + cost > budget) break
      kept.unshift(entry)
      used += cost
    }
    return `${renderedHead}${notice}${kept.join('\n\n')}`.trimEnd()
  }

  async appendLifeEntry({ title = '随手记', summary, at = Date.now() }) {
    return this._enqueue(async () => {
      const content = (await this._read(this.filePath)) || INITIAL
      const block = entryBlock(at, this.timeZone, title, summary)
      const marker = `\n${LIFE_HEADER}\n`
      let next
      if (content.includes(marker)) {
        next = `${content.trimEnd()}\n\n${block}`
      } else {
        next = `${content.trimEnd()}\n\n${LIFE_HEADER}\n\n${block}`
      }
      const left = await this._archiveIfNeeded(next)
      await this._write(this.filePath, left)
      return { filePath: this.filePath, archived: next !== left }
    })
  }

  async addLongTerm(text, at = Date.now()) {
    return this._enqueue(async () => {
      const value = String(text ?? '').trim()
      if (value === '') throw new Error('长期记忆内容不能为空')
      let content = (await this._read(this.filePath)) || INITIAL
      const line = `- ${zonedDayKey(at, this.timeZone)} · ${value.replace(/\r?\n+/gu, ' ')}`
      const start = '<!-- fish:longterm:start -->'
      const end = '<!-- fish:longterm:end -->'
      if (!content.includes(start) || !content.includes(end)) {
        content = `${content.trimEnd()}\n\n## 长期记忆\n${start}\n${line}\n${end}\n`
      } else {
        content = content.replace(end, `${line}\n${end}`)
      }
      const left = await this._archiveIfNeeded(content)
      await this._write(this.filePath, left)
      return { filePath: this.filePath, archived: content !== left }
    })
  }

  /** Move the oldest life entries into the archive until the live notebook fits. */
  async _archiveIfNeeded(content) {
    if (content.length <= this.archiveAtChars) return content
    const { head, entries } = splitLifeEntries(content)
    if (entries.length <= 1) return content
    const removed = []
    let kept = [...entries]
    while (removed.length < entries.length - 1 && joinNotebook(head, kept).length > this.keepChars) {
      removed.push(kept.shift())
    }
    if (removed.length === 0) return content
    const archive = await this._read(this.archivePath)
    const addition = removed.join('\n\n')
    const nextArchive = archive.trim() === ''
      ? `${ARCHIVE_HEADER}${addition}\n`
      : `${archive.trimEnd()}\n\n${addition}\n`
    await this._write(this.archivePath, nextArchive)
    return joinNotebook(head, kept)
  }

  async archiveNow() {
    return this._enqueue(async () => {
      const content = (await this._read(this.filePath)) || INITIAL
      const next = await this._archiveIfNeeded(content)
      if (next !== content) await this._write(this.filePath, next)
      return { archived: next !== content }
    })
  }

  async readBounded(limit = 30000) {
    const content = await this.read()
    const text = content.trim()
    if (text.length <= limit) return text
    return `…（前面还有 ${text.length - limit} 个字符）\n\n${text.slice(-limit)}`
  }

  async readArchiveBounded(limit = 12000) {
    const text = (await this.readArchive()).trim()
    if (text === '') return '旧日记录里还没有内容。'
    if (text.length <= limit) return text
    return `…（更早的内容还有 ${text.length - limit} 个字符）\n\n${text.slice(-limit)}`
  }

  async search(query, { scope = 'all', limit = 20 } = {}) {
    const needle = String(query ?? '').trim().toLocaleLowerCase()
    if (needle === '') throw new Error('搜索内容不能为空')
    const sources = []
    if (scope === 'all' || scope === 'life') sources.push(['记事本', await this.read()])
    if (scope === 'all' || scope === 'archive') sources.push(['旧日记录', await this.readArchive()])
    const hits = []
    for (const [label, text] of sources) {
      let currentEntry = ''
      let currentSection = ''
      for (const line of text.split('\n')) {
        if (line.startsWith('## ')) currentSection = line.slice(3).trim()
        if (line.startsWith('### ')) currentEntry = line.slice(4).trim()
        if (line.toLocaleLowerCase().includes(needle)) {
          const location = [label, currentSection, currentEntry].filter(Boolean).join(' · ')
          hits.push(`[${location}] ${line.trim()}`)
          if (hits.length >= limit) return hits.join('\n')
        }
      }
    }
    return hits.length === 0 ? `记事本里没有找到「${query}」。` : hits.join('\n')
  }
}
