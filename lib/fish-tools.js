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
      execute: async (args) => ({ text: await runtime.writeNotebook(args) }),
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
      description: '从老大电脑的图库中随机挑几张照片或几个视频来翻看。照片每次最多 10 张，视频每次最多 3 个。只会返回本地路径，不会把照片内容发送到网络。',
      parameters: {
        kind: { type: 'string', enum: ['photo', 'video', 'any'], description: 'photo 看照片，video 看视频，any 都行；默认 any。' },
        count: { type: 'integer', description: '挑几个；默认照片 3 张、视频 1 个。' },
      },
      execute: async (args) => ({ text: await runtime.pickPhotos(args) }),
    }),
    tool({
      name: 'fish_bilibili_search',
      description: '按自己的兴趣搜索 Bilibili 视频。只把关键词发送给 Bilibili 的公开搜索接口，不读取老大账号或本地文件。想看时可以把返回的链接用浏览器打开。',
      parameters: {
        query: { type: 'string', required: true, description: '想搜的关键词。' },
        limit: { type: 'integer', description: '最多返回几个结果，默认 3。' },
      },
      timeoutMs: Math.max(5000, config.bilibiliSearchTimeoutMs + 5000),
      execute: async (args) => ({ text: await runtime.searchBilibili(args) }),
    }),
    tool({
      name: 'fish_contact_boss',
      description: '用手机（QQBot）给老大发一条消息。适合自主清醒时想联系老大；如果你正在和老大直接聊天，直接回复即可，不要再调用这个工具。消息会自动加入记事本，并有主动联系冷却。',
      parameters: {
        message: { type: 'string', required: true, description: '想让老大看到的话，简短自然一点。' },
      },
      timeoutMs: Math.max(30000, config.phoneDeliveryTimeoutMs + 5000),
      execute: async (args) => {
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
        if (typeof args.summary === 'string' && args.summary.trim() !== '') {
          await notebook.appendLifeEntry({ title: '睡前小记', summary: args.summary.trim(), at: Date.now() })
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
