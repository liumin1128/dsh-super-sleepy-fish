import fs from 'node:fs/promises'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { collectMediaFiles, isPathUnderRoot } from './photos.js'

const CAMERA_EXTENSIONS = new Set(['.jpg', '.jpeg', '.heic', '.heif'])
const SIPS = '/usr/bin/sips'

function sipsExec(file, args, options) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { encoding: 'utf8', windowsHide: true, maxBuffer: 4 * 1024 * 1024, ...options }, (error, stdout, stderr) => {
      if (error) {
        error.stdout = stdout
        error.stderr = stderr
        reject(error)
      } else {
        resolve({ stdout: String(stdout ?? ''), stderr: String(stderr ?? '') })
      }
    })
  })
}

export function isCameraPhotoExtension(filePath) {
  return CAMERA_EXTENSIONS.has(path.extname(String(filePath ?? '')).toLowerCase())
}

/**
 * Parse sips' multi-file metadata output. Each file is introduced by a
 * non-indented absolute path line, followed by indented "make: ..." lines.
 */
export function parseSipsMetadata(text) {
  const rows = []
  let current = null
  for (const rawLine of String(text ?? '').split(/\r?\n/u)) {
    if (rawLine.trim() === '') continue
    if (!/^\s/u.test(rawLine)) {
      current = { path: rawLine.trim(), make: '', model: '' }
      rows.push(current)
      continue
    }
    const match = /^\s+(make|model):\s*(.*)$/u.exec(rawLine)
    if (match !== null && current !== null) {
      const value = match[2].trim()
      if (value !== '' && value !== '<nil>') current[match[1]] = value
    }
  }
  return rows
}

export async function queryCameraMetadata(files, { exec = sipsExec, batchSize = 80, timeoutMs = 25_000 } = {}) {
  const result = new Map()
  const list = [...files]
  for (let index = 0; index < list.length; index += batchSize) {
    const chunk = list.slice(index, index + batchSize)
    let stdout = ''
    try {
      const output = await exec(SIPS, ['-g', 'make', '-g', 'model', ...chunk], { timeout: timeoutMs })
      stdout = output.stdout ?? ''
    } catch (error) {
      stdout = error?.stdout ?? ''
      if (stdout === '') continue
    }
    const rows = parseSipsMetadata(stdout)
    for (const row of rows) {
      result.set(path.resolve(row.path), { make: row.make, model: row.model })
    }
    for (const file of chunk) {
      result.set(path.resolve(file), result.get(path.resolve(file)) ?? { make: '', model: '' })
    }
  }
  return result
}

function shuffled(items, random) {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const fraction = Math.min(0.999999, Math.max(0, Number(random()) || 0))
    const swap = Math.floor(fraction * (index + 1))
    ;[copy[index], copy[swap]] = [copy[swap], copy[index]]
  }
  return copy
}

/**
 * Turn a HEIC/HEIF original into a cached JPEG at most 1600 px on its long
 * edge. JPEG originals are returned as they are. A .source.json sidecar lets
 * later wakes map a cached view path back to the user's original filename.
 */
export async function ensureViewablePhoto(sourcePath, {
  derivedDir,
  exec = sipsExec,
  platform = process.platform,
} = {}) {
  const ext = path.extname(sourcePath).toLowerCase()
  if (ext === '.jpg' || ext === '.jpeg') return sourcePath
  if (ext !== '.heic' && ext !== '.heif') throw new Error('只能转换 HEIC / HEIF 相机照片。')
  if (platform !== 'darwin') throw new Error('HEIC 照片需要 macOS 的 sips 才能转换。')
  if (typeof derivedDir !== 'string' || derivedDir === '') throw new Error('缺少 HEIC 转换缓存目录。')
  const stat = await fs.stat(sourcePath)
  const hash = createHash('sha256').update(path.resolve(sourcePath)).digest('hex').slice(0, 24)
  const outputPath = path.join(derivedDir, `${hash}-${Math.round(stat.mtimeMs)}-${stat.size}.jpg`)
  try {
    const cached = await fs.stat(outputPath)
    if (cached.size > 0) return outputPath
  } catch {
    // Not converted before.
  }
  await fs.mkdir(derivedDir, { recursive: true })
  const tempPath = `${outputPath}.${process.pid}.${randomUUID().slice(0, 8)}.tmp.jpg`
  try {
    await exec(SIPS, ['-s', 'format', 'jpeg', '-Z', '1600', sourcePath, '--out', tempPath], {
      timeout: 25_000,
      maxBuffer: 4 * 1024 * 1024,
    })
    const converted = await fs.stat(tempPath)
    if (!converted.isFile() || converted.size === 0) throw new Error('sips 没有生成 JPEG')
    await fs.rename(tempPath, outputPath)
    await fs.writeFile(`${outputPath}.source.json`, JSON.stringify({ sourcePath: path.resolve(sourcePath) }), { mode: 0o600 }).catch(() => {})
    return outputPath
  } catch (error) {
    await fs.rm(tempPath, { force: true }).catch(() => {})
    throw new Error(`HEIC 转 JPEG 失败：${error instanceof Error ? error.message : String(error)}`)
  }
}

/** If a view path is one of our cached HEIC-to-JPEG conversions, recover the original. */
export async function resolvePhotoSource(viewPath, derivedDir) {
  if (typeof viewPath !== 'string' || typeof derivedDir !== 'string' || !isPathUnderRoot(viewPath, derivedDir)) return viewPath
  try {
    const sidecar = JSON.parse(await fs.readFile(`${viewPath}.source.json`, 'utf8'))
    if (typeof sidecar?.sourcePath === 'string' && sidecar.sourcePath !== '') return sidecar.sourcePath
  } catch {
    // Fall back to the requested path.
  }
  return viewPath
}

/**
 * Pick only photos that look camera-captured: JPG/HEIC files whose sips
 * metadata has both camera Make and Model. Screenshots (PNG or no camera
 * metadata) and saved web images without camera EXIF are excluded.
 */
export async function pickCameraPhotos({
  roots,
  count = 3,
  random = Math.random,
  cache = new Map(),
  derivedDir,
  exec = sipsExec,
  platform = process.platform,
  maxScan = 20000,
} = {}) {
  const all = (await collectMediaFiles(roots, { maxScan })).filter((file) => isCameraPhotoExtension(file))
  const pending = []
  for (const file of all) {
    try {
      const stat = await fs.stat(file)
      const signature = `${stat.size}:${Math.round(stat.mtimeMs)}`
      const cached = cache.get(file)
      if (cached?.signature !== signature) pending.push({ file, signature })
    } catch {
      // A file that disappeared during the walk is skipped by the filter below.
    }
  }
  if (pending.length > 0) {
    let metadata = new Map()
    try {
      metadata = await queryCameraMetadata(pending.map((item) => item.file), { exec })
    } catch {
      metadata = new Map()
    }
    for (const item of pending) {
      const meta = metadata.get(path.resolve(item.file)) ?? { make: '', model: '' }
      cache.set(item.file, {
        signature: item.signature,
        camera: meta.make !== '' && meta.model !== '',
        make: meta.make,
        model: meta.model,
      })
    }
  }
  const present = new Set(all)
  for (const key of [...cache.keys()]) {
    if (!present.has(key)) cache.delete(key)
  }
  const cameraFiles = all.filter((file) => cache.get(file)?.camera === true)
  const items = []
  for (const sourcePath of shuffled(cameraFiles, random)) {
    if (items.length >= count) break
    try {
      const viewPath = await ensureViewablePhoto(sourcePath, { derivedDir, exec, platform })
      const meta = cache.get(sourcePath)
      items.push({
        kind: 'photo',
        path: viewPath,
        sourcePath,
        viewPath,
        name: path.basename(sourcePath),
        make: meta?.make ?? '',
        model: meta?.model ?? '',
      })
    } catch {
      // A broken HEIC or unavailable converter simply skips that candidate.
    }
  }
  return items
}
