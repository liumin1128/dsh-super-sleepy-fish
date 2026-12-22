import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanHtml, formatBilibiliResults, searchBilibili } from '../lib/bilibili.js'
import { buildFishPrompt, buildWakeNudge } from '../lib/persona.js'
import { normalizeConfig } from '../lib/config.js'

test('cleanHtml strips highlight tags and decodes common entities', () => {
  assert.equal(cleanHtml('<em class="keyword">猫</em> &amp; 狗&nbsp;&#x1F431;'), '猫 & 狗 🐱')
  assert.equal(cleanHtml('  a\n   b  '), 'a b')
})

test('searchBilibili maps public search results and sends only the query', async () => {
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
  await assert.rejects(() => searchBilibili('', {}), /关键词/u)
  await assert.rejects(
    () => searchBilibili('猫', { fetchImpl: async () => ({ ok: true, status: 200, async json() { return { code: -412, message: '请求被拦截' } } }) }),
    /请求被拦截/u,
  )
  await assert.rejects(
    () => searchBilibili('猫', { timeoutMs: 10, fetchImpl: (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))) }),
    /超时/u,
  )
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
