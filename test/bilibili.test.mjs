import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanHtml, formatBilibiliResults, resetBilibiliSessionForTests, searchBilibili } from '../lib/bilibili.js'
import { buildFishPrompt, buildWakeNudge } from '../lib/persona.js'
import { normalizeConfig } from '../lib/config.js'

test('cleanHtml strips highlight tags and decodes common entities', () => {
  assert.equal(cleanHtml('<em class="keyword">猫</em> &amp; 狗&nbsp;&#x1F431;'), '猫 & 狗 🐱')
  assert.equal(cleanHtml('  a\n   b  '), 'a b')
})

test('searchBilibili maps public search results and sends only the query', async () => {
  resetBilibiliSessionForTests()
  let requested
  const fakeFetch = async (url, init) => {
    requested = { url, init }
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          code: 0,
          data: {
            result: [
              { title: '<em class="keyword">猫</em>猫合集 &amp; 日常', author: 'UP A', duration: '3:20', bvid: 'BV1xx', description: '<p>简介</p>', play: 123 },
              { title: '没有 bvid 的条目' },
            ],
          },
        }
      },
    }
  }
  const results = await searchBilibili('可爱 猫', { limit: 5, timeoutMs: 1000, fetchImpl: fakeFetch })
  assert.equal(results.length, 1)
  assert.equal(results[0].title, '猫猫合集 & 日常')
  assert.equal(results[0].url, 'https://www.bilibili.com/video/BV1xx')
  assert.equal(requested.url.searchParams.get('keyword'), '可爱 猫')
  assert.equal(requested.url.searchParams.get('search_type'), 'video')
  assert.equal(requested.init.headers.referer, 'https://www.bilibili.com/')
  assert.match(formatBilibiliResults(results), /UP A/u)
  assert.match(formatBilibiliResults([]), /没有搜到/u)
})

test('searchBilibili surfaces API errors and timeouts', async () => {
  resetBilibiliSessionForTests()
  await assert.rejects(() => searchBilibili('', {}), /关键词/u)
  await assert.rejects(
    () => searchBilibili('猫', { retryDelayMs: 0, fetchImpl: async () => ({ ok: true, status: 200, async json() { return { code: -412, message: '请求被拦截' } } }) }),
    /请求被拦截/u,
  )
  await assert.rejects(
    () => searchBilibili('猫', { timeoutMs: 10, fetchImpl: (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))) }),
    /超时/u,
  )
})

test('searchBilibili bootstraps anonymous buvid cookies and sends browser-like headers', async () => {
  resetBilibiliSessionForTests()
  const calls = []
  const fakeFetch = async (url, init) => {
    calls.push({ url: String(url), init })
    if (String(url).includes('/x/frontend/finger/spi')) {
      return {
        ok: true, status: 200,
        async json() { return { code: 0, data: { b_3: 'B3_ANON', b_4: 'B4_ANON' } } },
      }
    }
    return {
      ok: true, status: 200,
      async json() { return { code: 0, data: { result: [{ bvid: 'BV1cookie', title: '饼干猫', author: 'UP', duration: '1:00', play: 9 }] } } },
    }
  }
  const results = await searchBilibili('猫 饼干', { limit: 2, timeoutMs: 1000, fetchImpl: fakeFetch })
  assert.equal(results[0].bvid, 'BV1cookie')
  assert.equal(calls.length, 2, 'first a cookie bootstrap, then the search')
  assert.match(calls[0].url, /\/x\/frontend\/finger\/spi$/u)
  assert.match(calls[0].init.headers['user-agent'], /Chrome\//u)
  assert.equal(calls[1].init.headers.referer, 'https://www.bilibili.com/')
  assert.match(calls[1].init.headers.cookie, /buvid3=B3_ANON/u)
  assert.match(calls[1].init.headers.cookie, /buvid4=B4_ANON/u)
  assert.match(calls[1].init.headers['user-agent'], /Chrome\//u)
  // A second search reuses the anonymous cookie instead of calling SPI again.
  await searchBilibili('猫 饼干 2', { limit: 2, timeoutMs: 1000, fetchImpl: fakeFetch })
  assert.equal(calls.filter((call) => call.url.includes('/finger/spi')).length, 1)
})

test('a Bilibili 412 is retried once with a freshly requested cookie', async () => {
  resetBilibiliSessionForTests()
  let spi = 0
  let search = 0
  const cookiesSeen = []
  const fakeFetch = async (url, init) => {
    if (String(url).includes('/x/frontend/finger/spi')) {
      spi += 1
      return { ok: true, status: 200, async json() { return { code: 0, data: { b_3: `B3_${spi}` } } } }
    }
    search += 1
    cookiesSeen.push(init.headers.cookie)
    if (search === 1) return { ok: false, status: 412, async json() { return { code: -412, message: '请求被拦截' } } }
    return { ok: true, status: 200, async json() { return { code: 0, data: { result: [{ bvid: 'BV1retry', title: '重试成功', author: 'UP', duration: '1:00', play: 1 }] } } } }
  }
  const results = await searchBilibili('猫', { retryDelayMs: 0, fetchImpl: fakeFetch })
  assert.equal(results[0].bvid, 'BV1retry')
  assert.equal(spi, 2)
  assert.equal(search, 2)
  assert.match(cookiesSeen[0], /B3_1/u)
  assert.match(cookiesSeen[1], /B3_2/u)
})

test('repeated HTTP 412 responses fail with a clear risk-control error', async () => {
  resetBilibiliSessionForTests()
  let search = 0
  const fakeFetch = async (url) => {
    if (String(url).includes('/x/frontend/finger/spi')) {
      return { ok: true, status: 200, async json() { return { code: 0, data: { b_3: 'B3' } } } }
    }
    search += 1
    return { ok: false, status: 412, async json() { return { code: -412, message: '请求被拦截' } } }
  }
  await assert.rejects(
    () => searchBilibili('猫', { retryDelayMs: 0, fetchImpl: fakeFetch }),
    /HTTP 412.*风控/u,
  )
  assert.equal(search, 2)
})

test('fish prompt includes the persona, fixed sleep rules and shared notebook', () => {
  const config = normalizeConfig({ timezone: 'Asia/Shanghai', dataDir: '/tmp/fish-prompt-test' }, {})
  const now = Date.parse('2026-12-22T10:00:00+08:00')
  const status = { phase: 'awake', paused: false, awakeReason: 'cycle', wakeCause: 'natural' }
  const prompt = buildFishPrompt({ mode: 'autonomous', now, config, notebookText: '# 大肥鱼的记事本\n\n最近的小记', status })
  assert.match(prompt, /你是「大肥鱼」/u)
  assert.match(prompt, /01:00 到 09:00/u)
  assert.match(prompt, /fish_finish_activity/u)
  assert.match(prompt, /最近的小记/u)
  assert.match(prompt, /全新的独立清醒/u)
  const chatPrompt = buildFishPrompt({ mode: 'chat', now, config, notebookText: '记事本内容', status: { ...status, awakeReason: 'chat' } })
  assert.match(chatPrompt, /不要调用 fish_contact_boss/u)
  assert.match(buildWakeNudge({ now, config, wakeCause: 'alarm' }), /闹钟/u)
})
