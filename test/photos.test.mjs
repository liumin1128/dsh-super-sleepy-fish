import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { collectMediaFiles, mediaKindOf, pickMedia } from '../lib/photos.js'

async function fixture() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fish-photos-'))
  await fs.mkdir(path.join(dir, 'trip'), { recursive: true })
  await fs.mkdir(path.join(dir, 'Photos Library.photoslibrary', 'originals', '00'), { recursive: true })
  await fs.mkdir(path.join(dir, 'Photos Library.photoslibrary', 'database'), { recursive: true })
  await fs.writeFile(path.join(dir, 'a.jpeg'), 'x')
  await fs.writeFile(path.join(dir, 'trip', 'b.png'), 'x')
  await fs.writeFile(path.join(dir, 'trip', 'clip.mov'), 'x')
  await fs.writeFile(path.join(dir, 'trip', 'notes.txt'), 'x')
  await fs.writeFile(path.join(dir, 'trip', 'unsupported.heic'), 'x')
  await fs.writeFile(path.join(dir, 'Photos Library.photoslibrary', 'originals', '00', 'orig.jpeg'), 'x')
  await fs.writeFile(path.join(dir, 'Photos Library.photoslibrary', 'database', 'thumb.jpeg'), 'x')
  return dir
}

test('mediaKindOf recognizes photos and videos but ignores unsupported files', () => {
  assert.equal(mediaKindOf('/x/a.JPEG'), 'photo')
  assert.equal(mediaKindOf('/x/a.webp'), 'photo')
  assert.equal(mediaKindOf('/x/a.mov'), 'video')
  assert.equal(mediaKindOf('/x/a.heic'), null)
  assert.equal(mediaKindOf('/x/a.txt'), null)
})

test('collectMediaFiles walks roots and only original assets inside Photos bundles', async () => {
  const dir = await fixture()
  const files = await collectMediaFiles([dir])
  assert.equal(files.some((file) => file.endsWith('/a.jpeg')), true)
  assert.equal(files.some((file) => file.endsWith('/b.png')), true)
  assert.equal(files.some((file) => file.endsWith('/clip.mov')), true)
  assert.equal(files.some((file) => file.endsWith('/orig.jpeg')), true)
  assert.equal(files.some((file) => file.endsWith('/thumb.jpeg')), false)
  assert.equal(files.some((file) => file.endsWith('.heic') || file.endsWith('.txt')), false)
})

test('pickMedia filters by kind and never returns more than the available count', async () => {
  const dir = await fixture()
  const photos = await pickMedia({ roots: [dir], kind: 'photo', count: 10, random: () => 0 })
  assert.equal(photos.length, 3)
  assert.ok(photos.every((item) => item.kind === 'photo'))
  const videos = await pickMedia({ roots: [dir], kind: 'video', count: 10, random: () => 0.99 })
  assert.deepEqual(videos.map((item) => item.name), ['clip.mov'])
  const mixed = await pickMedia({ roots: [dir], kind: 'any', count: 2, random: () => 0.5 })
  assert.equal(mixed.length, 2)
})

test('missing photo roots yield an empty pick rather than throwing', async () => {
  assert.deepEqual(await pickMedia({ roots: ['/path/that/does/not/exist'], count: 3 }), [])
})
