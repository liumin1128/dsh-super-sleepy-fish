import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {
  ensureViewablePhoto,
  parseSipsMetadata,
  pickCameraPhotos,
  queryCameraMetadata,
  resolvePhotoSource,
} from '../lib/camera-photos.js'

function fakeSips(metadata) {
  const calls = []
  const exec = async (file, args) => {
    calls.push({ file, args: [...args] })
    if (args[0] === '-g') {
      const files = args.slice(4)
      const out = []
      for (const item of files) {
        const meta = metadata[path.basename(item)] ?? {}
        out.push(item)
        out.push(`  make: ${meta.make ?? '<nil>'}`)
        out.push(`  model: ${meta.model ?? '<nil>'}`)
      }
      return { stdout: `${out.join('\n')}\n`, stderr: '' }
    }
    if (args[0] === '-s') {
      const out = args[args.indexOf('--out') + 1]
      await fs.writeFile(out, Buffer.from([0xff, 0xd8, 0xff, 0xd9]))
      return { stdout: '', stderr: '' }
    }
    throw new Error(`unexpected sips args ${args.join(' ')}`)
  }
  return { exec, calls }
}

test('parseSipsMetadata handles paths with spaces and <nil> values', () => {
  const text = [
    '/Users/example/Pictures/Photos Library.photoslibrary/originals/00/A.HEIC',
    '  make: Apple',
    '  model: iPhone 15 Pro',
    '/Users/example/Pictures/saved 网图.jpg',
    '  make: <nil>',
    '  model: <nil>',
    '',
  ].join('\n')
  const rows = parseSipsMetadata(text)
  assert.equal(rows.length, 2)
  assert.equal(rows[0].make, 'Apple')
  assert.equal(rows[0].model, 'iPhone 15 Pro')
  assert.equal(rows[1].make, '')
  assert.equal(rows[1].model, '')
})

test('queryCameraMetadata maps metadata back to each requested file', async () => {
  const files = ['/tmp/a.jpg', '/tmp/b.jpg']
  const { exec, calls } = fakeSips({ 'a.jpg': { make: 'Apple', model: 'iPhone 15 Pro' } })
  const metadata = await queryCameraMetadata(files, { exec })
  assert.equal(metadata.get('/tmp/a.jpg')?.make, 'Apple')
  assert.equal(metadata.get('/tmp/b.jpg')?.make, '')
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].args.slice(0, 4), ['-g', 'make', '-g', 'model'])
})

test('pickCameraPhotos keeps camera-captured JPG/HEIC, excludes screenshots/web images, converts HEIC and caches metadata', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fish-camera-pick-'))
  const derived = await fs.mkdtemp(path.join(os.tmpdir(), 'fish-camera-derived-'))
  const names = ['IMG_0001.JPG', 'IMG_0002.HEIC', 'screenshot.png', 'saved.jpg', 'web.heic', 'no_meta.jpg']
  for (const name of names) await fs.writeFile(path.join(dir, name), `${name}-bytes`)
  const metadata = {
    'IMG_0001.JPG': { make: 'Apple', model: 'iPhone 15 Pro' },
    'IMG_0002.HEIC': { make: 'HUAWEI', model: 'HN3-U01' },
    'screenshot.png': { make: 'Apple', model: 'iPhone 15 Pro' },
    'saved.jpg': { make: '<nil>', model: '<nil>' },
    'web.heic': { make: '<nil>', model: '<nil>' },
  }
  const { exec, calls } = fakeSips(metadata)
  const cache = new Map()
  try {
    const items = await pickCameraPhotos({ roots: [dir], count: 10, random: () => 0.5, cache, derivedDir: derived, exec })
    assert.equal(items.length, 2)
    assert.deepEqual(new Set(items.map((item) => path.basename(item.sourcePath))), new Set(['IMG_0001.JPG', 'IMG_0002.HEIC']))
    const jpeg = items.find((item) => item.sourcePath.endsWith('IMG_0001.JPG'))
    assert.equal(jpeg.viewPath, jpeg.sourcePath)
    const heic = items.find((item) => item.sourcePath.endsWith('IMG_0002.HEIC'))
    assert.notEqual(heic.viewPath, heic.sourcePath)
    assert.equal(heic.viewPath.endsWith('.jpg'), true)
    assert.equal((await fs.stat(heic.viewPath)).size > 0, true)
    assert.equal(heic.make, 'HUAWEI')
    assert.equal(heic.model, 'HN3-U01')
    assert.equal(await resolvePhotoSource(heic.viewPath, derived), heic.sourcePath)
    assert.equal(await resolvePhotoSource(jpeg.sourcePath, derived), jpeg.sourcePath)
    const metaCalls = calls.filter((call) => call.args[0] === '-g').length
    assert.equal(metaCalls, 1)
    const second = await pickCameraPhotos({ roots: [dir], count: 10, random: () => 0.5, cache, derivedDir: derived, exec })
    assert.equal(second.length, 2)
    assert.equal(calls.filter((call) => call.args[0] === '-g').length, metaCalls, 'metadata is cached by size and mtime')
    // Screenshots and saved web images are never returned even if their extension is JPG.
    const uniqueNames = new Set(second.map((item) => path.basename(item.sourcePath)))
    assert.equal(uniqueNames.has('screenshot.png'), false)
    assert.equal(uniqueNames.has('saved.jpg'), false)
    assert.equal(uniqueNames.has('web.heic'), false)
    assert.equal(uniqueNames.has('no_meta.jpg'), false)
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
    await fs.rm(derived, { recursive: true, force: true })
  }
})

test('ensureViewablePhoto converts HEIC via sips only once and leaves JPEG sources alone', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fish-camera-convert-'))
  try {
    const source = path.join(dir, 'IMG_1234.HEIC')
    const jpeg = path.join(dir, 'IMG_5678.jpeg')
    await fs.writeFile(source, 'heic bytes')
    await fs.writeFile(jpeg, 'jpeg bytes')
    assert.equal(await ensureViewablePhoto(jpeg, { derivedDir: path.join(dir, 'derived') }), jpeg)
    const calls = []
    const exec = async (_file, args) => {
      calls.push(args)
      if (args[0] === '-s') await fs.writeFile(args[args.indexOf('--out') + 1], Buffer.from([0xff, 0xd8, 0xff, 0xd9]))
      return { stdout: '', stderr: '' }
    }
    const view = await ensureViewablePhoto(source, { derivedDir: path.join(dir, 'derived'), exec, platform: 'darwin' })
    assert.equal(view.endsWith('.jpg'), true)
    assert.equal(calls.length, 1)
    const again = await ensureViewablePhoto(source, { derivedDir: path.join(dir, 'derived'), exec, platform: 'darwin' })
    assert.equal(again, view)
    assert.equal(calls.length, 1, 'a cached conversion is reused')
    assert.equal(await resolvePhotoSource(view, path.join(dir, 'derived')), path.resolve(source))
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
})
