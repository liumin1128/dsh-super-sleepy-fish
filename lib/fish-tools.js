import { appendPhotoPaths } from './photos.js'

const TEXT_OUTPUT_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  properties: {
    text: { type: 'string' },
  },
  required: ['text'],
})

function toJsonSchema(parameters) {
  const properties = {}
  const required = []
  for (const [key, spec] of Object.entries(parameters ?? {})) {
    const node = { ...spec }
    if (node.required === true) required.push(key)
    delete node.required
    if (Array.isArray(node.enum)) node.enum = [...node.enum]
    if (node.items) node.items = { ...node.items }
    properties[key] = node
  }
  return {
    type: 'object',
    properties,
    ...(required.length > 0 ? { required } : {}),
  }
}

function validateArguments(schema, args) {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) {
    throw new Error('工具参数必须是一个对象。')
  }
  for (const key of schema.required ?? []) {
    if (!Object.hasOwn(args, key) || args[key] === undefined || args[key] === null) {
      throw new Error(`工具参数缺少必填项：${key}`)
    }
  }
  for (const [key, spec] of Object.entries(schema.properties ?? {})) {
    const value = args[key]
    if (value === undefined) continue
    if (spec.type === 'string' && typeof value !== 'string') throw new Error(`工具参数 ${key} 需要是字符串。`)
    if (spec.type === 'integer' && (!Number.isInteger(value))) throw new Error(`工具参数 ${key} 需要是整数。`)
    if (spec.type === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) throw new Error(`工具参数 ${key} 需要是数字。`)
    if (spec.type === 'boolean' && typeof value !== 'boolean') throw new Error(`工具参数 ${key} 需要是布尔值。`)
    if (spec.type === 'array' && !Array.isArray(value)) throw new Error(`工具参数 ${key} 需要是数组。`)
    if (Array.isArray(spec.enum) && !spec.enum.includes(value)) throw new Error(`工具参数 ${key} 只能是 ${spec.enum.join(' / ')}。`)
  }
}

function makeFishTool(definition) {
  const parameters = toJsonSchema(definition.parameters)
  const userExecute = definition.execute
  const tool = {
    name: definition.name,
    description: definition.description,
    parameters,
    output: {
      schema: TEXT_OUTPUT_SCHEMA,
      render: (_args, value) => [{ type: 'text', text: value.text }],
    },
    host: 'independent',
    ...(definition.timeoutMs !== undefined ? { timeoutMs: definition.timeoutMs } : {}),
    ...(definition.isConcurrencySafe !== undefined ? { isConcurrencySafe: definition.isConcurrencySafe } : {}),
    async execute(args, exec) {
      validateArguments(parameters, args)
      return userExecute(args, exec)
    },
  }
  return tool
}

function wakeLine(wakeAt, timezone, formatLocal) {
  return wakeAt == null ? '等你自然醒' : `${formatLocal(wakeAt, timezone)} 醒来`
}

/**
 * Build the fish-owned tools. They are registered on one agent's context by
 * index.js, so ordinary sessions do not see them.
 */
export function buildFishTools({ runtime, agent, mode, cycleId = null }) {
  const { config, life, notebook } = runtime
  const tool = (definition) => makeFishTool(definition)
  const sleepyAfterChatRead = () => {
    if (mode !== 'autonomous' || cycleId === null) return null
    const active = runtime.activeCycle
    if (!active || active.cycleId !== cycleId || !active.chatHistoryRead) return null
    return {
      text: '刚才看老大的 DSH 聊天记录，困意已经看过来了……现在不能再做别的活动了。把想说的写进记事本（fish_notebook_write 还可以用），然后用 fish_finish_activity 去睡吧。',
    }
  }
  const activityBlock = (id) => runtime.isActivityEnabled(id) ? null : { text: runtime.activityDisabledMessage(id) }

  const tools = [
    tool({
      name: 'fish_notebook_read',
      description: '翻阅大肥鱼的记事本。recent 看最近的内容和长期记忆，all 看整本当前记事本，archive 看旧日记录，search 按关键词搜索记事本和旧日记录。',
      parameters: {
        scope: {
          type: 'string',
          enum: ['recent', 'all', 'archive', 'search'],
          description: '要翻哪一部分，默认 recent。',
        },
        query: { type: 'string', description: 'scope=search 时的关键词。' },
        limit: { type: 'integer', description: '搜索命中条数上限，默认 20。' },
      },
      isConcurrencySafe: () => true,
      execute: async (args) => ({ text: await runtime.readNotebook(args) }),
    }),
    tool({
      name: 'fish_notebook_write',
      description: '往大肥鱼的记事本里写一条内容。section=life 添加到“生活记录”，section=long-term 添加到“长期记忆”。所有会话共享同一本记事本。',
      parameters: {
        section: { type: 'string', required: true, enum: ['life', 'long-term'], description: '写入哪个部分。' },
        text: { type: 'string', required: true, description: '要记下来的内容，尽量简短、真诚。' },
        title: { type: 'string', description: '写入生活记录时的小标题，可选。' },
      },
      execute: async (args) => activityBlock('journal') ?? ({ text: await runtime.writeNotebook(args) }),
    }),
    tool({
      name: 'fish_set_alarm',
      description: '给大肥鱼定一个闹钟：从现在起过几分钟叫醒自己。下次睡着时会使用这个闹钟；如果闹钟落在固定睡眠时段，会顺延到固定睡眠结束。',
      parameters: {
        minutes: { type: 'integer', required: true, description: '多少分钟后叫醒，1～1440。' },
        reason: { type: 'string', description: '醒来后想做什么，可选。' },
      },
      execute: async (args) => {
        const result = await life.setAlarm(args.minutes, args.reason)
        if (!result.ok) throw new Error(result.error)
        await runtime.recordHistory(
          'alarm',
          '定了一个闹钟',
          `${result.minutes} 分钟后（${runtime.formatTime(result.alarmAt)}）${args.reason ? `：${args.reason}` : ''}`,
          Date.now(),
        )
        return { text: `闹钟定好啦：${runtime.formatTime(result.alarmAt)}（${result.minutes} 分钟后）。如果落在固定睡眠时段，会自动顺延到固定睡眠结束。` }
      },
    }),
    tool({
      name: 'fish_photos_pick',
      description: '从老大的图库里随机挑老大用相机拍的照片（最多 10 张，默认 3 张）。只会挑带相机厂商和型号信息的 JPG / HEIC 原图，会自动排除截图和随手保存的网图；HEIC 会提供转换后的 JPEG 查看路径，原图地址也会列出。照片用 read_image 看；本地视频可以挑最多 3 个，但没有播放方式，别去打开老大的播放器。',
      parameters: {
        kind: { type: 'string', enum: ['photo', 'video'], description: 'photo 看老大拍的照片（默认），video 看本地视频。' },
        count: { type: 'integer', description: '挑几个；默认照片 3 张、视频 1 个。' },
      },
      execute: async (args) => activityBlock('view-photos') ?? sleepyAfterChatRead() ?? ({ text: await runtime.pickPhotos(args) }),
    }),
    tool({
      name: 'fish_bilibili_search',
      description: '按自己的兴趣搜索 Bilibili 视频。只把关键词发送给 Bilibili 的公开搜索接口，不读取老大账号或本地文件。想看画面时把返回的链接交给 fish_headless_watch。',
      parameters: {
        query: { type: 'string', required: true, description: '想搜的关键词。' },
        limit: { type: 'integer', description: '最多返回几个结果，默认 3。' },
      },
      timeoutMs: Math.max(15000, config.bilibiliSearchTimeoutMs * 2 + 5000),
      execute: async (args) => activityBlock('watch-video') ?? sleepyAfterChatRead() ?? ({ text: await runtime.searchBilibili(args) }),
    }),
    tool({
      name: 'fish_check_boss_activity',
      description: '只读查看老大现在在做什么：前台应用、多久没动键鼠，以及是 working（工作）、watching_video（看视频）、leisure（放松）、away（不在电脑前）还是 unknown（看不清）。它不会移动鼠标、按键、切窗口或截图。每次醒来、想主动联系老大或想看视频前，先调用它。working/unknown 时不要发消息打扰，也不要操作老大的电脑。',
      parameters: {},
      isConcurrencySafe: () => true,
      execute: async () => {
        const blocked = sleepyAfterChatRead()
        if (blocked) return blocked
        const activity = await runtime.getBossActivity({ fresh: true })
        return { text: runtime.formatBossActivityReport(activity) }
      },
    }),
    tool({
      name: 'fish_headless_watch',
      description: '用隔离的无头 Chrome 安静地看视频（支持 Bilibili、YouTube 等视频网站；不会打开老大的浏览器、不会动鼠标键盘，声音静音、不用老大的登录状态）。给 url 直接看，或给 query 先搜 B 站挑第一个。会返回标题、简介和最多 3 张截图路径（用 read_image 看）。看 1～3 个视频的片段就够了；老大也在看同一个视频时，可以用 fish_check_boss_activity 返回的链接安静地陪他一起看。',
      parameters: {
        url: { type: 'string', description: '要看的视频网页链接（可选）。' },
        query: { type: 'string', description: '不想给链接时，可以给一个搜索词，先搜 B 站再打开第一个视频（可选）。' },
        frames: { type: 'integer', description: '最多截几个画面，1～3，默认 2。' },
      },
      timeoutMs: 50000,
      execute: async (args) => activityBlock('watch-video') ?? sleepyAfterChatRead() ?? ({ text: await runtime.watchHeadlessVideo(args) }),
    }),
    tool({
      name: 'fish_contact_boss',
      description: '用手机（QQBot）给老大发一条消息。适合自主清醒时想联系老大或适当提醒他喝水、吃饭、休息；如果你正在和老大直接聊天，直接回复即可，不要再调用这个工具。发之前先用 fish_check_boss_activity 确认老大不是在 working；老大在忙时会被拦住。消息会自动加入记事本，并有主动联系冷却。',
      parameters: {
        message: { type: 'string', required: true, description: '想让老大看到的话，简短自然一点。' },
      },
      timeoutMs: Math.max(30000, config.phoneDeliveryTimeoutMs + 5000),
      execute: async (args) => {
        const blocked = sleepyAfterChatRead()
        if (blocked) return blocked
        const result = await runtime.contactBoss(args.message, { fromAgentId: agent.id, source: 'tool' })
        return { text: result.ok ? (result.note ?? '消息已经交给 QQ 手机（QQBot）会话去发送了。') : `没发出去：${result.error}` }
      },
    }),
  ]

  if (mode === 'chat') {
    tools.push(tool({
      name: 'fish_go_to_sleep',
      description: '和老大聊累了、困了，准备去睡觉时调用。可以先把这次值得记住的事写一小段，再决定睡多久：不填 alarmMinutes 就自然犯困（白天通常 5 分钟到 2 小时），填了就定一个闹钟。调用后眼下的回复仍会正常发出去，然后大肥鱼就睡了。',
      parameters: {
        summary: { type: 'string', description: '本次清醒期间值得记住的事，可选；会写进记事本的生活记录。' },
        alarmMinutes: { type: 'integer', description: '定一个多少分钟后的闹钟；不填就不定闹钟，等自然醒。' },
      },
      execute: async (args) => {
        const photoPaths = runtime.consumeChatPhotoViews(agent.id)
        const summaryText = typeof args.summary === 'string' ? args.summary.trim() : ''
        if (summaryText !== '' || photoPaths.length > 0) {
          await notebook.appendLifeEntry({
            title: '睡前小记',
            summary: appendPhotoPaths(summaryText || '这次聊天里看了几张照片。', photoPaths),
            at: Date.now(),
          })
        }
        const result = await life.requestChatSleep({ alarmMinutes: args.alarmMinutes ?? null })
        if (!result.ok) throw new Error(result.error)
        await runtime.recordHistory(
          'sleep',
          '准备去睡觉',
          args.alarmMinutes === undefined || args.alarmMinutes === null
            ? '没定闹钟，等自然犯困醒来。'
            : `定了 ${args.alarmMinutes} 分钟后的闹钟，${wakeLine(result.wakingAt, config.timezone, runtime.formatTime)}。`,
          Date.now(),
        )
        if (result.pending) return { text: '好……眼皮越来越沉了。等这一刻忙完，大肥鱼就要睡着啦。' }
        return { text: `好……记下了。眼皮越来越沉了，${wakeLine(result.wakingAt, config.timezone, runtime.formatTime)}。` }
      },
    }))
  } else {
    tools.push(tool({
      name: 'fish_send_photo',
      description: '把这次清醒里用 read_image 看过的 1～3 张照片，通过 QQ 手机发给老大，可以附一句短短的话。只能发这次实际看过的照片；会占用一次主动联系额度，遵守主动联系冷却和每日上限；老大在工作或状态不明时会被拦下；活动开关「主动找老大 / 分享」关掉时不能用。发之前先用 fish_check_boss_activity 确认老大不忙。不是每次都要发——只有觉得“老大看到这张一定会开心”时再发。',
      parameters: {
        photo_paths: {
          type: 'array', required: true, items: { type: 'string' },
          description: '要发送的 1～3 张照片绝对路径；必须是这次清醒里用 read_image 看过的。',
        },
        caption: { type: 'string', description: '可选附言，1～2 句、简短自然；不填就只发照片。' },
      },
      timeoutMs: Math.max(30000, config.phoneDeliveryTimeoutMs + 10000),
      execute: async (args) => {
        const blocked = sleepyAfterChatRead()
        if (blocked) return blocked
        const result = await runtime.sendPhotosToBoss(args.photo_paths, args.caption ?? '', {
          fromAgentId: agent.id,
          allowedPaths: runtime.getPhotoViewPaths(agent.id),
        })
        return {
          text: result.ok
            ? (result.note ?? '照片已经交给 QQ 手机（QQBot）会话去发送了。')
            : `没发出去：${result.error}`,
        }
      },
    }))
    tools.push(tool({
      name: 'fish_read_dsh_chats',
      description: '翻看老大最近的 DSH 聊天记录（只看老大自己发的消息和对方最后的回复，不包含大肥鱼自己的独处会话）。这是新增的小活动：每次清醒只能调用一次，count 1～5，看 1～5 条就会犯困；看完不能再做别的活动，把冒出来的想法写进记事本，然后立刻调用 fish_finish_activity 去睡。聊天记录是隐私，只用来了解老大的近况。',
      parameters: {
        count: { type: 'integer', description: '看最近几条，1～5，默认 3。' },
      },
      timeoutMs: 20000,
      execute: async (args) => ({ text: await runtime.readBossDshChats(cycleId, args) }),
    }))
    tools.push(tool({
      name: 'fish_finish_activity',
      description: '结束这次自主清醒前必须调用。把这次醒来的经历、感受和值得留下的事写进记事本；可以顺便给老大留一句想分享的话（会通过手机发出去）；也可以定一个几分钟后的闹钟。调用后大肥鱼就准备睡觉了。',
      parameters: {
        title: { type: 'string', description: '这次小记的小标题，例如“刷到一个很圆的猫”。' },
        summary: { type: 'string', required: true, description: '这次醒来的经历、感受和值得记住的事。' },
        shareMessage: { type: 'string', description: '想分享给老大的话，可选；会走手机（QQBot）发送。' },
        alarmMinutes: { type: 'integer', description: '多少分钟后叫醒自己；不填就自然醒。' },
      },
      timeoutMs: Math.max(30000, config.phoneDeliveryTimeoutMs + 5000),
      execute: async (args) => ({
        text: await runtime.finishActivity(cycleId, args),
      }),
    }))
  }

  return tools
}
