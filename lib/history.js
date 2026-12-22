import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

/**
 * Small durable event feed for the fish page. It is a human-facing activity
 * log, not the authoritative life state: the state file and notebook remain
 * the source of truth. Each append rewrites a compact JSONL file atomically.
 */
export class HistoryLog {
  constructor(filePath, { maxEntries = 1000 } = {}) {
    this.filePath = filePath
    this.maxEntries = maxEntries
    this._queue = Promise.resolve()
  }

  _enqueue(task) {
    const run = this._queue.then(task, task)
    this._queue = run.catch(() => {})
    return run
  }

  async _readRows() {
    let text = ''
    try {
      text = await fs.readFile(this.filePath, 'utf8')
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
      return []
    }
    const rows = []
    for (const line of text.split('\n')) {
      if (line.trim() === '') continue
      try {
        const value = JSON.parse(line)
        if (value && typeof value === 'object' && Number.isFinite(value.at) && typeof value.title === 'string') rows.push(value)
      } catch {
        // A truncated final line after an abrupt stop should not hide earlier history.
      }
    }
    return rows
  }

  async _writeRows(rows) {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true })
    const tmp = `${this.filePath}.${process.pid}.${randomUUID()}.tmp`
    const body = rows.length === 0 ? '' : `${rows.map((row) => JSON.stringify(row)).join('\n')}\n`
    await fs.writeFile(tmp, body, { encoding: 'utf8', mode: 0o600 })
    await fs.rename(tmp, this.filePath)
  }

  async init() {
    return this._enqueue(async () => {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true })
      try {
        await fs.access(this.filePath)
      } catch {
        await this._writeRows([])
      }
    })
  }

  async append({ type, title, detail = '', at = Date.now() }) {
    return this._enqueue(async () => {
      const rows = await this._readRows()
      const entry = {
        at: Number.isFinite(at) ? at : Date.now(),
        type: String(type || 'event').slice(0, 40),
        title: String(title || '发生了一件事').slice(0, 160),
        detail: String(detail ?? '').slice(0, 600),
      }
      rows.push(entry)
      const keep = rows.length > this.maxEntries * 1.5 ? rows.slice(-this.maxEntries) : rows
      await this._writeRows(keep)
      return entry
    })
  }

  /** Return newest-first entries, limited to `limit`. */
  async read(limit = 100) {
    return this._enqueue(async () => {
      const rows = await this._readRows()
      const count = Math.max(0, Math.trunc(Number(limit) || 0))
      return rows.slice(-count).reverse()
    })
  }
}
