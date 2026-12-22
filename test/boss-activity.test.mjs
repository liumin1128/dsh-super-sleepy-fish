import test from 'node:test'
import assert from 'node:assert/strict'
import {
  classifyBossActivity,
  createBossActivityDetector,
  describeBossActivity,
  isVideoUrl,
} from '../lib/boss-activity.js'

function fakeExec(handlers) {
  const calls = []
  const exec = async (file, args, options) => {
    calls.push({ file, args, options })
    for (const handler of handlers) {
      const value = handler(file, args)
      if (value !== undefined) return value
    }
    throw new Error(`unexpected exec ${file} ${args.join(' ')}`)
  }
  return { exec, calls }
}

test('isVideoUrl recognizes common video pages but not ordinary work pages', () => {
  assert.equal(isVideoUrl('https://www.bilibili.com/video/BV1abc/'), true)
  assert.equal(isVideoUrl('https://www.youtube.com/watch?v=abc'), true)
  assert.equal(isVideoUrl('https://youtu.be/abc'), true)
  assert.equal(isVideoUrl('https://github.com/liumin1128/dsh-super-sleepy-fish'), false)
  assert.equal(isVideoUrl('https://www.bilibili.com/'), false)
  assert.equal(isVideoUrl('not a url'), false)
})

test('classifyBossActivity is conservative around work and unknown apps', () => {
  const working = classifyBossActivity({
    idleSeconds: 22,
    app: { name: 'DeepSeek Harness', bundleId: 'com.google.VSCode', pid: 42 },
  })
  assert.equal(working.category, 'working')
  assert.equal(working.canMessage, false)
  assert.equal(working.canOperateComputer, false)
  assert.match(describeBossActivity(working), /不要碰电脑/u)
  assert.match(describeBossActivity(working), /不要发消息打扰/u)

  const unknown = classifyBossActivity({ idleSeconds: null, app: null })
  assert.equal(unknown.category, 'unknown')
  assert.equal(unknown.canMessage, false)
  assert.match(describeBossActivity(unknown), /先当作老大正在忙/u)
})

test('watching a video is detected before idle time and exposes a watch-along link', () => {
  const watching = classifyBossActivity({
    idleSeconds: 1200,
    app: { name: 'Google Chrome', bundleId: 'com.google.Chrome', pid: 9 },
    browserTab: { url: 'https://www.bilibili.com/video/BV1round/?x=1', title: '一只很圆的猫' },
  })
  assert.equal(watching.category, 'watching_video')
  assert.equal(watching.canMessage, true)
  assert.equal(watching.canOperateComputer, false)
  assert.equal(watching.video.url, 'https://www.bilibili.com/video/BV1round/?x=1')
  assert.equal(watching.video.title, '一只很圆的猫')
  assert.match(describeBossActivity(watching), /fish_headless_watch/u)

  const videoApp = classifyBossActivity({
    idleSeconds: 900,
    app: { name: 'IINA', bundleId: 'com.colliderli.iina', pid: 10 },
  })
  assert.equal(videoApp.category, 'watching_video')
  assert.equal(videoApp.video.source, 'app')
  assert.equal(videoApp.video.url, null)
})

test('away and leisure states allow a gentle message while keeping the computer off-limits', () => {
  const away = classifyBossActivity({
    idleSeconds: 301,
    app: { name: 'Finder', bundleId: 'com.apple.finder' },
  })
  assert.equal(away.category, 'away')
  assert.equal(away.canMessage, true)
  assert.equal(away.canOperateComputer, false)

  const leisure = classifyBossActivity({
    idleSeconds: 10,
    app: { name: 'Music', bundleId: 'com.apple.Music' },
  })
  assert.equal(leisure.category, 'leisure')
  assert.equal(leisure.canMessage, true)
  assert.match(describeBossActivity(leisure), /喝水、吃饭、休息/u)
})

test('detector uses only read-only observation commands and reads a front Chrome video', async () => {
  const { exec, calls } = fakeExec([
    (file) => file === '/usr/sbin/ioreg'
      ? { stdout: '  "HIDIdleTime" = 42000000000\n', stderr: '' }
      : undefined,
    (file, args) => file === '/usr/bin/osascript' && args[0] === '-l'
      ? { stdout: '{"name":"Google Chrome","bundleId":"com.google.Chrome","pid":77}\n', stderr: '' }
      : undefined,
    (file, args) => file === '/usr/bin/osascript' && args[1].includes('URL of active tab')
      ? { stdout: 'https://www.bilibili.com/video/BV1together\n', stderr: '' }
      : undefined,
    (file, args) => file === '/usr/bin/osascript' && args[1].includes('title of active tab')
      ? { stdout: '一起看这个\n', stderr: '' }
      : undefined,
  ])
  const detector = createBossActivityDetector({
    platform: 'darwin',
    exec,
    awayThresholdSeconds: 300,
  })
  const activity = await detector.observe()
  assert.equal(activity.category, 'watching_video')
  assert.equal(activity.idleSeconds, 42)
  assert.equal(activity.foreground.name, 'Google Chrome')
  assert.equal(activity.video.url, 'https://www.bilibili.com/video/BV1together')
  assert.equal(activity.video.title, '一起看这个')
  assert.equal(calls.length, 4)
  assert.ok(calls.every((call) => call.file === '/usr/sbin/ioreg' || call.file === '/usr/bin/osascript'))
  assert.ok(calls.every((call) => typeof call.options === 'number'), 'the detector must pass the timeout as a positive integer')
  assert.ok(calls.every((call) => !call.args.some((arg) => /activate|click|typeText|pressKey|sendKeyEvent/u.test(arg))))
})

test('detector degrades to a quiet unknown state when observation fails', async () => {
  const exec = async () => { throw new Error('permission denied') }
  const detector = createBossActivityDetector({ platform: 'darwin', exec })
  const activity = await detector.observe()
  assert.equal(activity.category, 'unknown')
  assert.equal(activity.canMessage, false)
  assert.equal(activity.foreground, null)

  const otherPlatform = createBossActivityDetector({ platform: 'linux', exec })
  assert.equal((await otherPlatform.observe()).category, 'unknown')
})
