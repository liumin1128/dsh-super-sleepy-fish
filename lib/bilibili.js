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

/**
 * Search Bilibili's public video index. Only the query string is sent to
 * bilibili.com; no local file, notebook or QQ content is attached.
 */
export async function searchBilibili(query, { limit = 5, timeoutMs = 8000, fetchImpl = globalThis.fetch } = {}) {
  const keyword = String(query ?? '').trim()
  if (keyword === '') throw new Error('想搜什么呀？先告诉大肥鱼一个关键词。')
  if (typeof fetchImpl !== 'function') throw new Error('当前环境没有可用的网络请求')
  const url = new URL('https://api.bilibili.com/x/web-interface/search/type')
  url.searchParams.set('search_type', 'video')
  url.searchParams.set('keyword', keyword)
  url.searchParams.set('page', '1')
  url.searchParams.set('page_size', String(Math.max(1, Math.min(20, limit))))
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(url, {
      headers: {
        'user-agent': 'Mozilla/5.0 (DeepSeek Harness Super-Sleepy Fish)',
        referer: 'https://www.bilibili.com/',
        accept: 'application/json',
      },
      signal: controller.signal,
    })
    if (!response.ok) throw new Error(`Bilibili 回了 HTTP ${response.status}`)
    const body = await response.json()
    if (body?.code !== 0) throw new Error(`Bilibili 搜索失败：${body?.message ?? body?.code ?? '未知原因'}`)
    const results = Array.isArray(body?.data?.result) ? body.data.result : []
    return results.map(normalizeResult).filter(Boolean).slice(0, limit)
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('Bilibili 太久没理大肥鱼，搜索超时了。')
    throw error
  } finally {
    clearTimeout(timer)
  }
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
