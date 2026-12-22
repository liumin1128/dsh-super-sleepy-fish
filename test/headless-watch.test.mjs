import test from 'node:test'
import assert from 'node:assert/strict'
import { findChromeBinary, validateVideoUrl } from '../lib/headless-watch.js'

test('validateVideoUrl accepts known video hosts and rejects arbitrary or unsafe URLs', () => {
  assert.equal(validateVideoUrl('https://www.bilibili.com/video/BV1abc/').hostname, 'www.bilibili.com')
  assert.equal(validateVideoUrl('https://youtu.be/abc?t=10').hostname, 'youtu.be')
  assert.equal(validateVideoUrl('http://bilibili.com/video/BV1abc').protocol, 'http:')
  assert.throws(() => validateVideoUrl('https://github.com/liumin1128/dsh-super-sleepy-fish'), /视频网站/u)
  assert.throws(() => validateVideoUrl('file:///tmp/video.mp4'), /http/u)
  assert.throws(() => validateVideoUrl('javascript:alert(1)'), /http/u)
  assert.throws(() => validateVideoUrl('not a url'), /有效/u)
})

test('findChromeBinary honors an explicit executable and otherwise degrades to null', () => {
  assert.equal(findChromeBinary({ configured: '/bin/sh', platform: 'darwin', env: {} }), '/bin/sh')
  assert.equal(findChromeBinary({ configured: '/definitely/not/a/chrome', platform: 'plan9', env: {} }), null)
})
