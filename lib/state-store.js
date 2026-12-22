import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

/** Small atomic JSON store for the life engine's own state. */
export class JsonStateStore {
  constructor(filePath) {
    this.filePath = filePath
    this._queue = Promise.resolve()
    this._last = null
  }

  _enqueue(task) {
    const run = this._queue.then(task, task)
    this._queue = run.catch(() => {})
    return run
  }

  async load() {
    return this._enqueue(async () => {
      try {
        const text = await fs.readFile(this.filePath, 'utf8')
        const value = JSON.parse(text)
        this._last = value
        return value
      } catch (error) {
        if (error?.code === 'ENOENT') return null
        this._last = { __corrupt: true, error: String(error?.message ?? error) }
        return this._last
      }
    })
  }

  async save(value) {
    return this._enqueue(async () => {
      this._last = value
      await fs.mkdir(path.dirname(this.filePath), { recursive: true })
      const tmp = `${this.filePath}.${process.pid}.${randomUUID()}.tmp`
      await fs.writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
      await fs.rename(tmp, this.filePath)
    })
  }
}
