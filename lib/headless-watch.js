import fs from 'node:fs/promises'
import { accessSync, constants as fsConstants } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'

const VIDEO_HOST_SUFFIXES = [
  'bilibili.com',
  'youtube.com',
  'youtu.be',
  'vimeo.com',
  'iqiyi.com',
  'youku.com',
  'mgtv.com',
  'douyin.com',
  'twitch.tv',
  'netflix.com',
]

export function validateVideoUrl(input) {
  let parsed
  try {
    parsed = new URL(String(input ?? '').trim())
  } catch {
    throw new Error('视频链接不是有效的网址。')
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('无头浏览器只打开 http/https 视频链接。')
  }
  const host = parsed.hostname.toLocaleLowerCase()
  if (!VIDEO_HOST_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`))) {
    throw new Error('这个链接不是已知的视频网站；想放松的话，打开 Bilibili 等视频网站就好。')
  }
  return parsed
}

export function findChromeBinary({ configured = '', platform = process.platform, env = process.env } = {}) {
  const candidates = []
  if (typeof configured === 'string' && configured.trim() !== '') candidates.push(configured.trim())
  if (typeof env.CHROME_PATH === 'string' && env.CHROME_PATH.trim() !== '') candidates.push(env.CHROME_PATH.trim())
  if (platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    )
  } else if (platform === 'win32') {
    if (env.PROGRAMFILES) candidates.push(path.join(env.PROGRAMFILES, 'Google', 'Chrome', 'Application', 'chrome.exe'))
    if (env['PROGRAMFILES(X86)']) candidates.push(path.join(env['PROGRAMFILES(X86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'))
  } else {
    candidates.push('/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium')
  }
  for (const candidate of candidates) {
    try {
      accessSync(candidate, fsConstants.X_OK)
      return candidate
    } catch {
      // Try the next candidate.
    }
  }
  return null
}

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })

function withTimeout(promise, ms, label) {
  let timer
  const guard = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label}超时`)), ms)
    timer.unref?.()
  })
  return Promise.race([promise, guard]).finally(() => clearTimeout(timer))
}

async function freePort() {
  const server = net.createServer()
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const port = server.address().port
  await new Promise((resolve) => server.close(resolve))
  return port
}

class CdpConnection {
  constructor(webSocketUrl) {
    this.nextId = 1
    this.pending = new Map()
    this.closed = false
    this.ws = new WebSocket(webSocketUrl)
    this.ws.addEventListener('message', (event) => {
      let message
      try {
        message = JSON.parse(typeof event.data === 'string' ? event.data : String(event.data))
      } catch {
        return
      }
      if (typeof message.id !== 'number') return
      const pending = this.pending.get(message.id)
      if (pending === undefined) return
      this.pending.delete(message.id)
      clearTimeout(pending.timer)
      if (message.error) pending.reject(new Error(`浏览器调试接口出错：${message.error.message || 'unknown error'}`))
      else pending.resolve(message.result)
    })
    this.ws.addEventListener('close', () => {
      this.closed = true
      for (const pending of this.pending.values()) {
        clearTimeout(pending.timer)
        pending.reject(new Error('无头浏览器已经关闭'))
      }
      this.pending.clear()
    })
  }

  async open(timeoutMs = 5000) {
    if (this.ws.readyState === 1) return
    await withTimeout(new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true })
      this.ws.addEventListener('error', () => reject(new Error('连不上无头浏览器的调试端口')), { once: true })
    }), timeoutMs, '连接无头浏览器')
  }

  send(method, params = {}, timeoutMs = 10_000) {
    if (this.closed) return Promise.reject(new Error('无头浏览器已经关闭'))
    return new Promise((resolve, reject) => {
      const id = this.nextId++
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`浏览器操作超时：${method}`))
      }, timeoutMs)
      timer.unref?.()
      this.pending.set(id, { resolve, reject, timer })
      try {
        this.ws.send(JSON.stringify({ id, method, params }))
      } catch (error) {
        clearTimeout(timer)
        this.pending.delete(id)
        reject(error)
      }
    })
  }

  close() {
    try {
      this.ws.close()
    } catch {
      // Already closed.
    }
  }
}

async function inspectValue(cdp, expression) {
  const result = await cdp.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  })
  if (result.exceptionDetails) {
    throw new Error(`页面脚本执行失败：${result.exceptionDetails.text || 'unknown error'}`)
  }
  return result.result?.value
}

const READ_PAGE = `(() => {
  const video = document.querySelector('video');
  const description = document.querySelector('meta[name="description"]')?.content || '';
  const text = (document.body?.innerText || '').replace(/\\s+/g, ' ').trim();
  return {
    title: document.title || '',
    url: location.href || '',
    description: description.replace(/\\s+/g, ' ').trim().slice(0, 700),
    text: text.slice(0, 1200),
    video: video ? {
      duration: Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null,
      currentTime: Number.isFinite(video.currentTime) ? video.currentTime : 0,
      paused: Boolean(video.paused),
      width: video.videoWidth || 0,
      height: video.videoHeight || 0,
    } : null,
  };
})()`

async function waitForCdp(port, timeoutMs = 12_000) {
  const deadline = Date.now() + timeoutMs
  let lastError
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1200) })
      if (response.ok) return await response.json()
    } catch (error) {
      lastError = error
    }
    await sleep(150)
  }
  throw new Error(`无头浏览器启动失败：${lastError?.message ?? '没有响应'}`)
}

async function stopChrome(child) {
  if (!child || child.exitCode !== null) return
  const exited = new Promise((resolve) => child.once('exit', resolve))
  try {
    if (process.platform === 'win32') child.kill('SIGTERM')
    else process.kill(-child.pid, 'SIGTERM')
  } catch {
    try { child.kill('SIGTERM') } catch { /* already gone */ }
  }
  const ended = await Promise.race([exited.then(() => true), sleep(2500).then(() => false)])
  if (ended) return
  try {
    if (process.platform === 'win32') child.kill('SIGKILL')
    else process.kill(-child.pid, 'SIGKILL')
  } catch {
    try { child.kill('SIGKILL') } catch { /* already gone */ }
  }
  await Promise.race([exited, sleep(1000)])
}

async function captureJpeg(cdp, targetPath) {
  const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 72, fromSurface: true })
  await fs.writeFile(targetPath, Buffer.from(shot.data, 'base64'))
}

/**
 * Watch a small slice of a video in an isolated headless Chrome process. It
 * uses a fresh temporary profile, muted audio, and never sends input to the
 * user's foreground applications or shares their browser profile/session.
 */
export async function watchVideoHeadless({
  url,
  chromePath = '',
  outputDir,
  frames = 2,
  platform = process.platform,
  env = process.env,
} = {}) {
  const targetUrl = validateVideoUrl(url)
  const chrome = chromePath || findChromeBinary({ platform, env })
  if (!chrome) throw new Error('没有找到 Chrome / Chromium，没法启动无头浏览器。')
  if (typeof outputDir !== 'string' || outputDir === '') throw new Error('缺少无头浏览器截图的保存目录。')
  const frameCount = Math.max(1, Math.min(3, Math.trunc(Number(frames) || 2)))
  await fs.mkdir(outputDir, { recursive: true })
  const profileDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fish-headless-'))
  const port = await freePort()
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-sync',
    '--disable-background-networking',
    '--disable-component-update',
    '--mute-audio',
    '--autoplay-policy=no-user-gesture-required',
    '--window-size=1280,720',
    '--lang=zh-CN',
    `--user-data-dir=${profileDir}`,
    `--remote-debugging-port=${port}`,
    'about:blank',
  ]
  const child = spawn(chrome, args, {
    stdio: ['ignore', 'ignore', 'ignore'],
    detached: platform !== 'win32',
    windowsHide: true,
  })
  let cdp = null
  try {
    await waitForCdp(port)
    const newResponse = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent('about:blank')}`, {
      method: 'PUT',
      signal: AbortSignal.timeout(5000),
    })
    if (!newResponse.ok) throw new Error(`无法打开无头浏览器页面（HTTP ${newResponse.status}）`)
    const target = await newResponse.json()
    cdp = new CdpConnection(target.webSocketDebuggerUrl)
    await cdp.open()
    await cdp.send('Page.enable')
    await cdp.send('Runtime.enable')
    await cdp.send('Page.navigate', { url: targetUrl.href })

    // Wait for the page and then give SPA players a little time to mount.
    const deadline = Date.now() + 9000
    let meta = null
    while (Date.now() < deadline) {
      await sleep(500)
      try {
        meta = await inspectValue(cdp, READ_PAGE)
        if (meta?.video || (Date.now() > deadline - 4500 && meta?.title)) break
      } catch {
        // Navigation can briefly invalidate the execution context.
      }
    }
    if (!meta) meta = await inspectValue(cdp, READ_PAGE)
    // Isolated headless visitors can trigger a site's login prompt. Dismiss it
    // with Escape inside the headless page so it does not cover the video frame.
    try {
      await cdp.send('Input.dispatchKeyEvent', {
        type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27,
      })
      await cdp.send('Input.dispatchKeyEvent', {
        type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27,
      })
      await sleep(300)
      meta = await inspectValue(cdp, READ_PAGE).catch(() => meta)
    } catch {
      // A missing prompt or an unsupported input call should not stop the watch.
    }

    const framesOut = []
    const token = `${Date.now()}-${randomUUID().slice(0, 8)}`
    if (!meta.video) {
      const pageShot = path.join(outputDir, `headless-${token}-page.jpg`)
      await captureJpeg(cdp, pageShot)
      framesOut.push({ kind: 'page', atSeconds: null, path: pageShot })
    } else {
      await inspectValue(cdp, `(async () => {
        const v = document.querySelector('video');
        if (!v) return false;
        try { v.muted = true; } catch {}
        try { await v.play(); } catch {}
        return true;
      })()`)
      await sleep(900)
      const first = await inspectValue(cdp, READ_PAGE)
      const duration = Number.isFinite(first?.video?.duration) && first.video.duration > 2 ? first.video.duration : null
      let targets = []
      if (duration !== null) {
        for (let i = 1; i <= frameCount; i += 1) {
          const at = Math.max(1, Math.min(duration - 1, Math.round((duration * i) / (frameCount + 1))))
          if (!targets.includes(at)) targets.push(at)
        }
      } else {
        targets = [Math.max(2, Math.round(first?.video?.currentTime || 0) + 2)]
      }
      for (let i = 0; i < targets.length; i += 1) {
        const at = targets[i]
        try {
          await inspectValue(cdp, `(async () => {
            const v = document.querySelector('video');
            if (!v) return false;
            try { v.muted = true; v.currentTime = ${Number(at)}; } catch {}
            try { await v.play(); } catch {}
            await new Promise((resolve) => setTimeout(resolve, 1300));
            return { ok: true, currentTime: v.currentTime };
          })()`)
        } catch {
          await sleep(1300)
        }
        let current = at
        try {
          const after = await inspectValue(cdp, READ_PAGE)
          if (after?.video && Number.isFinite(after.video.currentTime)) current = after.video.currentTime
        } catch {
          // Keep the requested timestamp as a best-effort label.
        }
        const shotPath = path.join(outputDir, `headless-${token}-${i + 1}.jpg`)
        await captureJpeg(cdp, shotPath)
        framesOut.push({ kind: 'video', atSeconds: Math.round(current * 10) / 10, path: shotPath })
      }
      meta = await inspectValue(cdp, READ_PAGE).catch(() => meta)
    }

    return {
      ok: true,
      url: meta?.url || targetUrl.href,
      title: meta?.title || '',
      description: meta?.description || '',
      text: meta?.text || '',
      video: meta?.video
        ? {
          durationSeconds: meta.video.duration === null ? null : Math.round(meta.video.duration * 10) / 10,
          currentTimeSeconds: Math.round((meta.video.currentTime || 0) * 10) / 10,
          width: meta.video.width,
          height: meta.video.height,
        }
        : null,
      frames: framesOut,
    }
  } finally {
    cdp?.close()
    await stopChrome(child)
    await fs.rm(profileDir, { recursive: true, force: true }).catch(() => {})
  }
}
