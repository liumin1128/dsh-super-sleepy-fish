import { readFileSync } from 'node:fs'

/**
 * Resolve the boss's private QQBot conversation from QQBot's persisted session map.
 * Only c2c keys belong to the phone bridge; group chats are never adopted.
 */
export function resolveBossPhone(prefs, bossOpenId = '') {
  const sessionIds = prefs?.sessionIds
  if (!sessionIds || typeof sessionIds !== 'object') return null
  const candidates = []
  for (const [key, sessionId] of Object.entries(sessionIds)) {
    if (typeof sessionId !== 'string' || sessionId === '') continue
    const match = /^qqbot:([^:]+):c2c:(.+)$/u.exec(key)
    if (match === null) continue
    candidates.push({ key, sessionId, appId: match[1], openId: match[2] })
  }
  if (bossOpenId !== '') return candidates.find((candidate) => candidate.openId === bossOpenId) ?? null
  return candidates.length === 1 ? candidates[0] : null
}

export function readPhonePrefsSync(filePath) {
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'))
  } catch {
    return null
  }
}

export function countBossPhoneCandidates(prefs) {
  if (!prefs?.sessionIds || typeof prefs.sessionIds !== 'object') return 0
  return Object.keys(prefs.sessionIds).filter((key) => /^qqbot:[^:]+:c2c:.+$/u.test(key)).length
}

export function buildRelayPrompt(message) {
  return [
    '【大肥鱼的手机消息草稿】',
    '这是另一段时间的你（大肥鱼）自己写下、此刻想通过手机 QQ 发给老大的消息。',
    '现在你就是大肥鱼。请把下面这段草稿原样发给老大：不要解释，不要加引号，不要改动措辞，也不要调用任何工具，只输出草稿本身。',
    '',
    '---草稿开始---',
    String(message),
    '---草稿结束---',
  ].join('\n')
}
