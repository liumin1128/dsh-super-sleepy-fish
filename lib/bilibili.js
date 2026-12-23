const NAMED_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

export function cleanHtml(text) {
  return String(text ?? '')
    .replace(/<[^>]*>/gu, '')
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/giu, (whole, entity) => {
      if (entity[0] === '#') {
        const hex = entity[1]?.toLowerCase() === 'x'
        const code = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10)
        return Number.isFinite(code) ? String.fromCodePoint(code) : whole
      }
      return NAMED_ENTITIES[entity.toLowerCase()] ?? whole
    })
    .replace(/\s+/gu, ' ')
    .trim()
}

function normalizeResult(item) {
  const bvid = String(item?.bvid ?? '').trim()
  if (bvid === '') return null
  const url = `https://www.bilibili.com/video/${bvid}`
  return {
    title: cleanHtml(item.title) || '（无标题）',
    author: cleanHtml(item.author),
    duration: cleanHtml(item.duration),
    bvid,
    url,
    description: cleanHtml(item.description).slice(0, 180),
    plays: Number(item.play) || 0,
  }
}

const BILIBILI_REFERER = 'https://www.bilibili.com/'
const BILIBILI_BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const BILIBILI_SPI_URL = 'https://api.bilibili.com/x/frontend/finger/spi'
let buvidCookie = null
let buvidPromise = null

/** Test helper: forget the anonymous buvid cookie cache. */
export function resetBilibiliSessionForTests() {
  buvidCookie = null
  buvidPromise = null
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function browserHeaders(cookie = '') {
  return {
    'user-agent': BILIBILI_BROWSER_UA,
    referer: BILIBILI_REFERER,
    accept: 'application/json, text/plain, */*',
    'accept-language': 'zh-CN,zh;q=0.9',
    ...(cookie === '' ? {} : { cookie }),
  }
}

/**
 * The search API often answers 412 to a fresh HTTP client even when the site
 * is reachable. Bilibili's own web front-end first asks the public SPI
 * endpoint for anonymous buvid3/buvid4 cookies, then sends them with the
 * search request. These are Bilibili's anonymous device cookies, never the
 * boss's account or browser cookies.
 */
async function loadBuvidCookie(fetchImpl, timeoutMs) {
  if (buvidCookie !== null) return buvidCookie
  if (buvidPromise !== null) return buvidPromise
  buvidPromise = (async () => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), Math.max(200, Math.min(3000, timeoutMs)))
    try {
      const response = await fetchImpl(BILIBILI_SPI_URL, {
        headers: browserHeaders(),
        signal: controller.signal,
      })
      if (response?.ok === false) return ''
      const body = await response.json()
      const b3 = typeof body?.data?.b_3 === 'string' ? body.data.b_3.trim() : ''
      const b4 = typeof body?.data?.b_4 === 'string' ? body.data.b_4.trim() : ''
      if (b3 === '') return ''
      buvidCookie = `buvid3=${b3}${b4 === '' ? '' : `; buvid4=${b4}`}`
      return buvidCookie
    } catch {
      return ''
    } finally {
      clearTimeout(timer)
    }
  })()
  try {
    return await buvidPromise
  } finally {
    buvidPromise = null
  }
}

function invalidateBuvidCookie() {
  buvidCookie = null
  buvidPromise = null
}

/**
 * Search Bilibili's public video index. Only the query string is sent to
 * bilibili.com; no local file, notebook or QQ content is attached. The
 * browser-like headers and anonymous buvid cookies avoid most HTTP 412
 * risk-control responses, and a 412 is retried once with a fresh cookie.
 */
export async function searchBilibili(query, {
  limit = 5,
  timeoutMs = 8000,
  fetchImpl = globalThis.fetch,
  retryDelayMs = 700,
  attempts = 2,
} = {}) {
  const keyword = String(query ?? '').trim()
  if (keyword === '') throw new Error('想搜什么呀？先告诉大肥鱼一个关键词。')
  if (typeof fetchImpl !== 'function') throw new Error('当前环境没有可用的网络请求')
  const url = new URL('https://api.bilibili.com/x/web-interface/search/type')
  url.searchParams.set('search_type', 'video')
  url.searchParams.set('keyword', keyword)
  url.searchParams.set('page', '1')
  url.searchParams.set('page_size', String(Math.max(1, Math.min(20, limit))))
  const totalAttempts = Math.max(1, Math.trunc(Number(attempts) || 1))
  let lastError = null
  for (let attempt = 0; attempt < totalAttempts; attempt += 1) {
    const cookie = await loadBuvidCookie(fetchImpl, timeoutMs)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    let retry = false
    try {
      const response = await fetchImpl(url, {
        headers: browserHeaders(cookie),
        signal: controller.signal,
      })
      if (response.status === 412) {
        lastError = new Error('Bilibili 搜索接口返回 HTTP 412（请求被风控拦截）')
        invalidateBuvidCookie()
        retry = true
      } else if (!response.ok) {
        throw new Error(`Bilibili 回了 HTTP ${response.status}`)
      } else {
        const body = await response.json()
        if (body?.code === 0) {
          const results = Array.isArray(body?.data?.result) ? body.data.result : []
          return results.map(normalizeResult).filter(Boolean).slice(0, limit)
        }
        if (body?.code === -412) {
          lastError = new Error(`Bilibili 搜索被风控拦截：${body?.message ?? '请求被拦截'}`)
          invalidateBuvidCookie()
          retry = true
        } else {
          throw new Error(`Bilibili 搜索失败：${body?.message ?? body?.code ?? '未知原因'}`)
        }
      }
    } catch (error) {
      if (error?.name === 'AbortError') throw new Error('Bilibili 太久没理大肥鱼，搜索超时了。')
      throw error
    } finally {
      clearTimeout(timer)
    }
    if (!retry) break
    if (attempt < totalAttempts - 1) await sleep(Math.max(0, Number(retryDelayMs) || 0))
  }
  throw lastError ?? new Error('Bilibili 搜索失败了')
}

export function formatBilibiliResults(results) {
  if (!Array.isArray(results) || results.length === 0) return '没有搜到合适的视频，换个词试试吧。'
  return results.map((item, index) => [
    `${index + 1}. ${item.title}`,
    `   UP 主：${item.author || '未知'} · 时长：${item.duration || '未知'} · 播放：${item.plays}`,
    `   链接：${item.url}`,
    item.description ? `   简介：${item.description}` : '',
  ].filter(Boolean).join('\n')).join('\n\n')
}
