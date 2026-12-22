import { execFile } from 'node:child_process'

/** Apps that mean "the boss is watching a video" even when their window title is generic. */
export const VIDEO_APP_BUNDLES = new Set([
  'com.apple.QuickTimePlayerX',
  'com.apple.TV',
  'com.colliderli.iina',
  'org.videolan.vlc',
  'io.mpv',
  'com.netflix.Netflix',
])

/** Active leisure apps that are neither work nor video: a gentle message is okay. */
export const LEISURE_APP_BUNDLES = new Set([
  'com.apple.Music',
  'com.apple.Podcasts',
  'com.apple.Photos',
  'com.apple.iBooksX',
  'com.apple.News',
  'com.spotify.client',
])

const VIDEO_URL_PATTERNS = [
  /(^|\.)bilibili\.com\/video\//iu,
  /(^|\.)bilibili\.com\/bangumi\/play\//iu,
  /(^|\.)youtube\.com\/watch/iu,
  /(^|\.)youtu\.be\//iu,
  /(^|\.)vimeo\.com\/\d+/iu,
  /(^|\.)iqiyi\.com\/v_/iu,
  /(^|\.)youku\.com\/v_show\//iu,
  /(^|\.)mgtv\.com\/b\//iu,
  /(^|\.)douyin\.com\/video\//iu,
  /(^|\.)twitch\.tv\/videos\//iu,
  /(^|\.)netflix\.com\/watch\//iu,
]

export function isVideoUrl(url) {
  if (typeof url !== 'string' || url === '') return false
  try {
    const parsed = new URL(url)
    return VIDEO_URL_PATTERNS.some((pattern) => pattern.test(parsed.hostname + parsed.pathname))
  } catch {
    return false
  }
}

/**
 * Turn read-only observation into a conservative "can I talk to the boss?"
 * policy. Video status is checked before idle time because watching a long
 * video naturally produces a large HID idle value.
 */
export function classifyBossActivity({
  idleSeconds = null,
  app = null,
  browserTab = null,
  awayThresholdSeconds = 300,
  observedAt = Date.now(),
} = {}) {
  const idle = Number.isFinite(idleSeconds) ? Math.max(0, Math.round(idleSeconds)) : null
  const foreground = app === null
    ? null
    : {
      name: String(app.name ?? '').slice(0, 120),
      bundleId: String(app.bundleId ?? '').slice(0, 160),
      pid: Number.isFinite(app.pid) ? app.pid : null,
    }
  const tabUrl = typeof browserTab?.url === 'string' ? browserTab.url : ''
  const tabTitle = typeof browserTab?.title === 'string' ? browserTab.title : ''
  const videoByTab = isVideoUrl(tabUrl)
  const videoByApp = foreground !== null && VIDEO_APP_BUNDLES.has(foreground.bundleId)
  const base = { supported: true, observedAt, idleSeconds: idle, foreground, canOperateComputer: false }

  if (videoByTab || videoByApp) {
    return {
      ...base,
      category: 'watching_video',
      canMessage: true,
      video: {
        url: videoByTab ? tabUrl.slice(0, 2000) : null,
        title: (tabTitle || foreground?.name || '').slice(0, 200),
        source: videoByTab ? 'browser' : 'app',
      },
    }
  }

  if (idle !== null && idle >= awayThresholdSeconds) {
    return { ...base, category: 'away', canMessage: true, video: null }
  }

  if (foreground === null) {
    return { ...base, category: 'unknown', canMessage: false, video: null }
  }

  if (LEISURE_APP_BUNDLES.has(foreground.bundleId) && idle !== null) {
    return { ...base, category: 'leisure', canMessage: true, video: null }
  }

  // This includes editors, terminals, DSH itself, non-video browser tabs,
  // unknown apps, and any case where idle time could not be read.
  return { ...base, category: 'working', canMessage: false, video: null }
}

export function describeBossActivity(activity) {
  const appName = activity.foreground?.name || '未知应用'
  const idle = activity.idleSeconds === null ? '' : `（最近 ${activity.idleSeconds} 秒前还在操作电脑）`
  switch (activity.category) {
    case 'watching_video':
      return `老大正在看视频${activity.video?.title ? `《${activity.video.title}》` : ''}${activity.video?.url ? `：${activity.video.url}` : ''}。不要操作老大的电脑或键鼠；可以调用 fish_headless_watch 打开同一个链接，在无头浏览器里安静地一起看。`
    case 'working':
      return `老大正在用电脑工作${idle}，当前前台应用是「${appName}」。不要碰电脑、不要切窗口，也不要发消息打扰；安静看记事本、DSH 聊天记录或用无头浏览器玩。`
    case 'leisure':
      return `老大正在用「${appName}」放松${idle}。不要操作老大的电脑或键鼠；可以安静地做自己的事，或适当发一句喝水、吃饭、休息的提醒。`
    case 'away':
      return `老大暂时不在电脑前（空闲约 ${activity.idleSeconds} 秒）。可以自己玩或休息，需要时也可以留一句关心的话。`
    default:
      return '现在看不清老大在用什么应用；先当作老大正在忙，不要操作电脑或发消息打扰。可以看记事本、DSH 聊天记录或用无头浏览器玩。'
  }
}

async function execText(file, args, timeoutMs = 2500) {
  return await new Promise((resolve, reject) => {
    // ioreg's full registry dump can be much larger than 64 KiB; too small a
    // buffer would lose the idle reading even though the foreground app works.
    execFile(file, args, { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024, encoding: 'utf8', windowsHide: true }, (error, stdout, stderr) => {
      if (error) {
        error.stdout = stdout
        error.stderr = stderr
        reject(error)
        return
      }
      resolve({ stdout: String(stdout ?? ''), stderr: String(stderr ?? '') })
    })
  })
}

const JXA_FRONTMOST = 'ObjC.import("AppKit"); var a=$.NSWorkspace.sharedWorkspace.frontmostApplication; JSON.stringify({name:ObjC.unwrap(a.localizedName),bundleId:ObjC.unwrap(a.bundleIdentifier),pid:Number(a.processIdentifier)});'

async function readIdleSeconds(exec) {
  const { stdout } = await exec('/usr/sbin/ioreg', ['-c', 'IOHIDSystem'], 2200)
  const match = /"HIDIdleTime"\s*=\s*(\d+)/u.exec(stdout)
  if (match === null) throw new Error('ioreg 输出里没有 HIDIdleTime')
  return Number(match[1]) / 1e9
}

async function readFrontmostApp(exec) {
  const { stdout } = await exec('/usr/bin/osascript', ['-l', 'JavaScript', '-e', JXA_FRONTMOST], 2500)
  const parsed = JSON.parse(stdout.trim())
  if (typeof parsed?.name !== 'string' || parsed.name === '') throw new Error('JXA 没有返回前台应用名')
  return {
    name: parsed.name,
    bundleId: typeof parsed.bundleId === 'string' ? parsed.bundleId : '',
    pid: Number.isFinite(parsed.pid) ? parsed.pid : null,
  }
}

async function readBrowserTab(exec, bundleId) {
  const chrome = bundleId === 'com.google.Chrome'
  const safari = bundleId === 'com.apple.Safari'
  if (!chrome && !safari) return null
  const urlScript = chrome
    ? 'tell application "Google Chrome" to get URL of active tab of front window'
    : 'tell application "Safari" to get URL of current tab of front window'
  const titleScript = chrome
    ? 'tell application "Google Chrome" to get title of active tab of front window'
    : 'tell application "Safari" to get name of current tab of front window'
  const [urlResult, titleResult] = await Promise.all([
    exec('/usr/bin/osascript', ['-e', urlScript], 2200),
    exec('/usr/bin/osascript', ['-e', titleScript], 2200),
  ])
  const url = urlResult.stdout.trim()
  const title = titleResult.stdout.trim()
  return url === '' && title === '' ? null : { url, title }
}

function errorDigest(error) {
  const parts = [error?.code, error?.message, error?.stderr, error?.stdout]
    .filter((part) => part !== undefined && part !== null && String(part).trim() !== '')
    .map((part) => String(part))
  return parts.join(' | ').replace(/\s+/gu, ' ').slice(0, 320) || 'unknown error'
}

/**
 * Read-only desktop observation. It never invokes keyboard or mouse input and
 * never activates an application. A failed observation is reported as
 * "unknown", which the policy treats as busy.
 */
export function createBossActivityDetector({
  platform = process.platform,
  exec = execText,
  awayThresholdSeconds = 300,
} = {}) {
  return {
    async observe() {
      const observedAt = Date.now()
      if (platform !== 'darwin') {
        return {
          supported: false,
          observedAt,
          idleSeconds: null,
          foreground: null,
          category: 'unknown',
          canMessage: false,
          canOperateComputer: false,
          video: null,
          diagnostics: { platform: `unsupported: ${platform}` },
        }
      }
      const diagnostics = {}
      let idleSeconds = null
      let app = null
      let browserTab = null
      try {
        idleSeconds = await readIdleSeconds(exec)
      } catch (error) {
        diagnostics.idle = errorDigest(error)
      }
      try {
        app = await readFrontmostApp(exec)
      } catch (error) {
        diagnostics.app = errorDigest(error)
      }
      if (app?.bundleId) {
        try {
          browserTab = await readBrowserTab(exec, app.bundleId)
        } catch (error) {
          diagnostics.browserTab = errorDigest(error)
        }
      }
      return {
        ...classifyBossActivity({ idleSeconds, app, browserTab, awayThresholdSeconds, observedAt }),
        diagnostics,
      }
    },
  }
}
