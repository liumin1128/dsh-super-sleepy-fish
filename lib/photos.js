import fs from 'node:fs/promises'
import path from 'node:path'

const IMAGE_EXTENSIONS = new Set(['.jpeg', '.jpg', '.png', '.webp', '.gif', '.heic', '.heif'])
const VIDEO_EXTENSIONS = new Set(['.mov', '.mp4', '.m4v', '.webm'])
const SKIP_DIRECTORIES = new Set(['database', 'private', 'internal', 'resources', 'scopes', 'external'])
export const PREVIEW_IMAGE_MIME = Object.freeze({
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
})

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

/** True when filePath is lexically inside one of the given roots. */
export function isPathUnderRoot(filePath, root) {
  if (typeof filePath !== 'string' || typeof root !== 'string' || filePath === '' || root === '') return false
  const rel = path.relative(path.resolve(root), path.resolve(filePath))
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel))
}

export function isKnownPhotoPath(filePath, roots) {
  return mediaKindOf(String(filePath ?? '')) === 'photo'
    && Array.isArray(roots)
    && roots.some((root) => isPathUnderRoot(filePath, root))
}

/**
 * Add the paths of photos actually viewed this wake to the bedtime summary.
 * Existing paths (for example ones the fish wrote herself) are not repeated.
 */
export function appendPhotoPaths(summary, paths) {
  const base = String(summary ?? '').trim()
  const unique = [...new Set((Array.isArray(paths) ? paths : [])
    .filter((item) => typeof item === 'string' && item.trim() !== '')
    .map((item) => item.trim()))]
  const missing = unique.filter((item) => !base.includes(item))
  if (missing.length === 0) return base
  return `${base}${base === '' ? '' : '\n\n'}看过的照片：\n${missing.map((item) => `- ${item}`).join('\n')}`
}

/** Parse absolute photo paths that stand alone on their own Markdown list line. */
export function extractPhotoPaths(text) {
  const paths = []
  for (const rawLine of String(text ?? '').split('\n')) {
    let line = rawLine.trim()
    if (line.startsWith('- ') || line.startsWith('* ')) line = line.slice(2).trim()
    if (line === '' || !line.startsWith('/')) continue
    if (PREVIEW_IMAGE_MIME[path.extname(line).toLowerCase()] === undefined) continue
    if (!paths.includes(line)) paths.push(line)
  }
  return paths
}

/**
 * Resolve an authenticated preview request. Only regular JPG/PNG/WebP/GIF
 * files inside the configured photo roots (or the headless screenshot folder)
 * are served; symlinks are checked after realpath.
 */
export async function resolvePreviewImage({ filePath, roots, maxBytes = 30 * 1024 * 1024 }) {
  if (typeof filePath !== 'string' || filePath.trim() === '') {
    return { ok: false, status: 400, code: 'bad-path', error: '缺少照片地址。' }
  }
  const abs = path.resolve(filePath.trim())
  const contentType = PREVIEW_IMAGE_MIME[path.extname(abs).toLowerCase()]
  if (contentType === undefined) {
    return { ok: false, status: 415, code: 'unsupported-image', error: '只能预览 JPG、PNG、WebP 或 GIF 照片。' }
  }
  let realPath
  let stat
  try {
    realPath = await fs.realpath(abs)
    stat = await fs.stat(realPath)
  } catch {
    return { ok: false, status: 404, code: 'not-found', error: '这张照片不存在，或者已经被移走了。' }
  }
  if (!stat.isFile()) {
    return { ok: false, status: 404, code: 'not-found', error: '这张照片不存在，或者已经被移走了。' }
  }
  if (stat.size > maxBytes) {
    return { ok: false, status: 413, code: 'too-large', error: '这张照片太大了，没法在这里预览。' }
  }
  let allowed = false
  for (const root of Array.isArray(roots) ? roots : []) {
    if (typeof root !== 'string' || root === '') continue
    try {
      const realRoot = await fs.realpath(root)
      const rel = path.relative(realRoot, realPath)
      if (rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel))) {
        allowed = true
        break
      }
    } catch {
      // A missing root cannot contain the requested file.
    }
  }
  if (!allowed) {
    return { ok: false, status: 403, code: 'forbidden', error: '这个路径不在可预览的照片目录里。' }
  }
  return { ok: true, realPath, contentType, size: stat.size }
}
