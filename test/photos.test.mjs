import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {
  appendPhotoPaths,
  collectMediaFiles,
  extractPhotoPaths,
  isKnownPhotoPath,
  mediaKindOf,
  pickMedia,
  resolvePreviewImage,
} from '../lib/photos.js'

async function fixture() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fish-photos-'))
  await fs.mkdir(path.join(dir, 'trip'), { recursive: true })
  await fs.mkdir(path.join(dir, 'Photos Library.photoslibrary', 'originals', '00'), { recursive: true })
  await fs.mkdir(path.join(dir, 'Photos Library.photoslibrary', 'database'), { recursive: true })
  await fs.writeFile(path.join(dir, 'a.jpeg'), 'x')
  await fs.writeFile(path.join(dir, 'trip', 'b.png'), 'x')
  await fs.writeFile(path.join(dir, 'trip', 'clip.mov'), 'x')
  await fs.writeFile(path.join(dir, 'trip', 'notes.txt'), 'x')
  await fs.writeFile(path.join(dir, 'trip', 'camera.heic'), 'x')
  await fs.writeFile(path.join(dir, 'Photos Library.photoslibrary', 'originals', '00', 'orig.jpeg'), 'x')
  await fs.writeFile(path.join(dir, 'Photos Library.photoslibrary', 'database', 'thumb.jpeg'), 'x')
  return dir
}

test('mediaKindOf recognizes photos (including HEIC) and videos but ignores unsupported files', () => {
  assert.equal(mediaKindOf('/x/a.JPEG'), 'photo')
  assert.equal(mediaKindOf('/x/a.webp'), 'photo')
  assert.equal(mediaKindOf('/x/a.mov'), 'video')
  assert.equal(mediaKindOf('/x/a.heic'), 'photo')
  assert.equal(mediaKindOf('/x/a.heif'), 'photo')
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
  assert.equal(files.some((file) => file.endsWith('/camera.heic')), true)
  assert.equal(files.some((file) => file.endsWith('.txt')), false)
})

test('pickMedia filters by kind and never returns more than the available count', async () => {
  const dir = await fixture()
  const photos = await pickMedia({ roots: [dir], kind: 'photo', count: 10, random: () => 0 })
  assert.equal(photos.length, 4)
  assert.ok(photos.every((item) => item.kind === 'photo'))
  const videos = await pickMedia({ roots: [dir], kind: 'video', count: 10, random: () => 0.99 })
  assert.deepEqual(videos.map((item) => item.name), ['clip.mov'])
  const mixed = await pickMedia({ roots: [dir], kind: 'any', count: 2, random: () => 0.5 })
  assert.equal(mixed.length, 2)
})

test('missing photo roots yield an empty pick rather than throwing', async () => {
  assert.deepEqual(await pickMedia({ roots: ['/path/that/does/not/exist'], count: 3 }), [])
})

test('appendPhotoPaths adds viewed photo addresses to the bedtime summary without repeating them', () => {
  const pathA = '/Users/example/Pictures/Photos Library.photoslibrary/originals/00/a.jpeg'
  const pathB = '/Users/example/Pictures/trip/b.png'
  const summary = '看到一只很圆的猫。'
  const withPhotos = appendPhotoPaths(summary, [pathA, pathB, pathA])
  assert.match(withPhotos, /^看到一只很圆的猫。\n\n看过的照片：\n- /u)
  assert.equal(withPhotos.split(pathA).length - 1, 1)
  assert.equal(withPhotos.split(pathB).length - 1, 1)
  assert.equal(appendPhotoPaths(withPhotos, [pathA]), withPhotos, 'existing paths are not repeated')
  assert.equal(appendPhotoPaths('', [pathA]), `看过的照片：\n- ${pathA}`)
  assert.equal(appendPhotoPaths('没有照片。', []), '没有照片。')
})

test('extractPhotoPaths reads paths with spaces from standalone list lines', () => {
  const withSpaces = '/Users/example/Pictures/Photos Library.photoslibrary/originals/00/orig.jpeg'
  const text = `看过的照片：\n- ${withSpaces}\n* /tmp/shot.png\n刚才提到的 /tmp/inline.jpg 不算单独一行。\n- /tmp/not-an-image.txt`
  assert.deepEqual(extractPhotoPaths(text), [withSpaces, '/tmp/shot.png'])
})

test('resolvePreviewImage only serves known photo roots after realpath checks', async () => {
  const dir = await fixture()
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'fish-photos-outside-'))
  await fs.writeFile(path.join(outside, 'secret.jpeg'), 'secret')
  await fs.writeFile(path.join(dir, 'trip', 'not-image.txt'), 'x')
  try {
    const good = await resolvePreviewImage({ filePath: path.join(dir, 'Photos Library.photoslibrary', 'originals', '00', 'orig.jpeg'), roots: [dir] })
    assert.equal(good.ok, true)
    assert.equal(good.contentType, 'image/jpeg')
    const png = await resolvePreviewImage({ filePath: path.join(dir, 'trip', 'b.png'), roots: [dir] })
    assert.equal(png.ok, true)
    assert.equal(png.contentType, 'image/png')
    assert.equal((await resolvePreviewImage({ filePath: path.join(outside, 'secret.jpeg'), roots: [dir] })).status, 403)
    assert.equal((await resolvePreviewImage({ filePath: path.join(dir, 'trip', 'not-image.txt'), roots: [dir] })).status, 415)
    assert.equal((await resolvePreviewImage({ filePath: path.join(dir, 'trip', 'missing.jpeg'), roots: [dir] })).status, 404)
    assert.equal(isKnownPhotoPath(path.join(dir, 'trip', 'b.png'), [dir]), true)
    assert.equal(isKnownPhotoPath(path.join(dir, 'trip', 'clip.mov'), [dir]), false)
    assert.equal(isKnownPhotoPath(path.join(outside, 'secret.jpeg'), [dir]), false)
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
    await fs.rm(outside, { recursive: true, force: true })
  }
})
