import test from 'node:test'
import assert from 'node:assert/strict'
import { buildPhotoRelayPrompt, buildRelayPrompt, countBossPhoneCandidates, resolveBossPhone } from '../lib/phone.js'

const prefs = {
  sessionIds: {
    'qqbot:100000001:c2c:OPENID_A': 'session-a',
    'qqbot:100000001:group:GROUP_X': 'session-group',
    'qqbot:100000001:c2c:OPENID_B': 'session-b',
  },
}

test('phone resolver only accepts private QQBot chats and needs no ambiguity', () => {
  assert.equal(resolveBossPhone(prefs, ''), null, 'two c2c chats are ambiguous without a configured boss')
  assert.equal(resolveBossPhone(prefs, 'OPENID_B')?.sessionId, 'session-b')
  assert.equal(resolveBossPhone(prefs, 'OPENID_B')?.openId, 'OPENID_B')
  assert.equal(resolveBossPhone(prefs, 'MISSING'), null)
  assert.equal(countBossPhoneCandidates(prefs), 2)
})

test('phone resolver picks the only c2c chat and ignores group sessions', () => {
  assert.equal(resolveBossPhone({ sessionIds: { 'qqbot:123:c2c:ONE': 'session-one' } })?.sessionId, 'session-one')
  assert.equal(resolveBossPhone({ sessionIds: { 'qqbot:123:group:G': 'session-g' } }), null)
  assert.equal(resolveBossPhone(null), null)
  assert.equal(resolveBossPhone({}), null)
})

test('relay prompt carries the draft verbatim and forbids adding commentary', () => {
  const draft = '老大，我刚看到一只超级圆的猫，好像你睡觉时的样子。'
  const prompt = buildRelayPrompt(draft)
  assert.ok(prompt.includes(draft))
  assert.match(prompt, /原样发给老大/u)
  assert.match(prompt, /不要调用任何工具/u)
  assert.match(prompt, /只输出草稿本身/u)
})

test('photo relay prompt asks the phone agent to send exact staged files and an optional caption', () => {
  const prompt = buildPhotoRelayPrompt(['/tmp/qq media/a photo.jpg', '/tmp/qq media/b.png'], '两张都在这里啦。')
  assert.match(prompt, /qqbot_send_file/u)
  assert.ok(prompt.includes('/tmp/qq media/a photo.jpg'))
  assert.ok(prompt.includes('/tmp/qq media/b.png'))
  assert.ok(prompt.includes('两张都在这里啦。'))
  assert.match(prompt, /不要改动路径/u)
  const silent = buildPhotoRelayPrompt(['/tmp/one.jpg'], '')
  assert.match(silent, /不要再额外输出文字/u)
  assert.doesNotMatch(silent, /附言开始/u)
})
