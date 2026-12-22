import fs from 'node:fs/promises'
import path from 'node:path'

const IMAGE_EXTENSIONS = new Set(['.jpeg', '.jpg', '.png', '.webp', '.gif'])
const VIDEO_EXTENSIONS = new Set(['.mov', '.mp4', '.m4v', '.webm'])
const SKIP_DIRECTORIES = new Set(['database', 'private', 'internal', 'resources', 'scopes', 'external'])

export function mediaKindOf(filePath) {
  const ext = path.extname(filePath).toLocaleLowerCase()
  if (IMAGE_EXTENSIONS.has(ext)) return 'photo'
  if (VIDEO_EXTENSIONS.has(ext)) return 'video'
  return null
}

/**
 * Walk the configured photo roots. Inside an Apple Photos bundle only the
 * `originals` directory is traversed, avoiding thumbnails and database files.
 */
export async function collectMediaFiles(roots, { maxScan = 20000 } = {}) {
  const found = new Set()
  let scanned = 0
  for (const root of roots) {
    const stack = [{ dir: root, depth: 0 }]
    while (stack.length > 0 && scanned < maxScan) {
      const current = stack.pop()
      let entries
      try {
        entries = await fs.readdir(current.dir, { withFileTypes: true })
      } catch {
        continue
      }
      for (const entry of entries) {
        if (scanned >= maxScan) break
        const full = path.join(current.dir, entry.name)
        if (entry.isDirectory()) {
          if (current.depth >= 9) continue
          if (entry.name.startsWith('.')) continue
          if (entry.name.endsWith('.photoslibrary')) {
            stack.push({ dir: path.join(full, 'originals'), depth: current.depth + 1 })
            continue
          }
          if (full.includes('.photoslibrary') && SKIP_DIRECTORIES.has(entry.name)) continue
          stack.push({ dir: full, depth: current.depth + 1 })
        } else if (entry.isFile()) {
          scanned += 1
          if (mediaKindOf(full) !== null) found.add(full)
        }
      }
    }
  }
  return [...found].sort()
}

function shuffledSample(items, count, random) {
  const copy = [...items]
  const take = Math.min(count, copy.length)
  for (let i = 0; i < take; i += 1) {
    const fraction = Math.min(0.999999, Math.max(0, Number(random()) || 0))
    const j = i + Math.floor(fraction * (copy.length - i))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy.slice(0, take)
}

export async function pickMedia({ roots, kind = 'any', count = 3, random = Math.random, maxScan = 20000 }) {
  const all = await collectMediaFiles(roots, { maxScan })
  const filtered = kind === 'any' ? all : all.filter((filePath) => mediaKindOf(filePath) === kind)
  return shuffledSample(filtered, count, random).map((filePath) => ({
    kind: mediaKindOf(filePath),
    path: filePath,
    name: path.basename(filePath),
  }))
}
