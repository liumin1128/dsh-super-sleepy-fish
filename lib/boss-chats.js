import path from 'node:path'
import { formatLocal } from './time.js'

function cleanText(value, maxChars) {
  const text = String(value ?? '').replace(/\s+/gu, ' ').trim()
  return text.length > maxChars ? `${text.slice(0, Math.max(0, maxChars - 1))}…` : text
}

function textOfContent(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter((block) => block?.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join(' ')
}

function headerIsBossSession(header, { fishPresetId, workspaceDir }) {
  if (header === null || typeof header !== 'object' || typeof header.id !== 'string') return false
  if (header.isSeeded === true) return false
  if ((header.delegationDepth ?? 0) > 0) return false
  if (header.parentSession !== undefined && header.parentSession !== null) return false
  if (header.origin !== undefined && header.origin !== null) return false
  if (header.agentPreset === fishPresetId) return false
  if (typeof header.cwd === 'string' && header.cwd !== '') {
    try {
      if (path.resolve(header.cwd) === path.resolve(workspaceDir)) return false
    } catch {
      // An unreadable cwd is still considered if the other checks pass.
    }
  }
  return true
}

/** Keep the boss's ordinary DSH conversations, never fish wake sessions or child agents. */
export function selectBossSessionRecords(records, { fishPresetId = 'super-sleepy-fish', workspaceDir = '' } = {}) {
  if (!Array.isArray(records)) return []
  return records.filter((record) => headerIsBossSession(record?.header, { fishPresetId, workspaceDir }))
}

/** Extract human-authored messages (and their final assistant reply) from one session log. */
export function extractBossChatEntries(events, {
  sessionId = '',
  sessionTitle = '',
  timeZone = 'Asia/Shanghai',
  limit = Number.POSITIVE_INFINITY,
} = {}) {
  if (!Array.isArray(events)) return []
  let title = cleanText(sessionTitle, 80)
  const entries = []
  for (const event of events) {
    if (event?.type === 'session/title') {
      const next = cleanText(event.data?.title, 80)
      if (next !== '') title = next
      continue
    }
    if (event?.type === 'user/message') {
      if (event.data?.source?.kind !== 'user') continue
      const text = cleanText(textOfContent(event.data?.content), 600)
      if (text === '') continue
      entries.push({
        time: Number.isFinite(event.time) ? event.time : 0,
        timeText: formatLocal(Number.isFinite(event.time) ? event.time : Date.now(), timeZone),
        sessionId: String(sessionId),
        sessionTitle: title || '未命名会话',
        userText: text,
        assistantText: '',
      })
      continue
    }
    if (event?.type === 'assistant/message' && entries.length > 0) {
      const text = cleanText(textOfContent(event.data?.message?.content), 420)
      if (text !== '') entries[entries.length - 1].assistantText = text
    }
  }
  // Title events can arrive after the first user message; apply the latest one
  // to every entry so each line has a recognizable conversation name.
  if (title !== '') for (const entry of entries) entry.sessionTitle = title
  return Number.isFinite(limit) ? entries.slice(-Math.max(0, Math.trunc(limit))) : entries
}

/**
 * Read only the newest candidate boss sessions and return the newest `count`
 * human messages across them. A broken or unavailable session is skipped.
 */
export async function collectRecentBossChats({
  records,
  readSession,
  fishPresetId = 'super-sleepy-fish',
  workspaceDir = '',
  count = 3,
  timeZone = 'Asia/Shanghai',
  maxSessions = 18,
} = {}) {
  const candidates = selectBossSessionRecords(records, { fishPresetId, workspaceDir }).slice(0, maxSessions)
  const collected = []
  for (const record of candidates) {
    let snapshot
    try {
      snapshot = await readSession(record.header.id)
    } catch {
      continue
    }
    const sessionId = String(snapshot?.session?.id ?? record.header.id)
    const entries = extractBossChatEntries(snapshot?.events ?? [], {
      sessionId,
      sessionTitle: '',
      timeZone,
    })
    collected.push(...entries)
  }
  collected.sort((a, b) => b.time - a.time)
  return collected.slice(0, Math.max(1, Math.min(5, Math.trunc(count))))
}

export function formatBossChatsText(entries, { timeZone = 'Asia/Shanghai' } = {}) {
  if (!Array.isArray(entries) || entries.length === 0) {
    return [
      '老大的 DSH 聊天记录里暂时没有可看的对话。',
      '',
      '这次「翻聊天记录」的小活动就到这里——困意一样爬上来了。每次清醒只能看这一次，把冒出来的想法写进记事本，然后用 fish_finish_activity 去睡吧。',
    ].join('\n')
  }
  const lines = [`【老大的 DSH 聊天记录 · 最近 ${entries.length} 条】`, '']
  entries.forEach((entry, index) => {
    lines.push(`${index + 1}. ${formatLocal(entry.time, timeZone)} · 会话「${entry.sessionTitle}」`)
    lines.push(`   老大：${entry.userText}`)
    lines.push(`   DSH：${entry.assistantText || '（这条还没有回复）'}`)
    lines.push('')
  })
  lines.push(`看完这 ${entries.length} 条，困意爬上来了。每次清醒只能看这一次，1～5 条就会犯困，不能再翻了；把冒出来的想法写进记事本，然后用 fish_finish_activity 去睡吧。`)
  return lines.join('\n')
}
