/**
 * 超级困的大肥鱼 — browser half.
 *
 * Adds the fish panel to the sidebar and a main page that reads the Host's
 * read-only overview route. Rendering uses only React from the page module
 * table, theme tokens, and the plugin's own stylesheet.
 */
window.__ModuleLoader__.load({
  id: 'dsh-super-sleepy-fish',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'super-sleepy-fish';
    const PANEL_ID = 'fish-life';
    const ROUTE = '/super-sleepy-fish/api/overview';
    const SETTINGS_ROUTE = '/super-sleepy-fish/api/settings';
    const PHOTO_ROUTE = '/super-sleepy-fish/api/photo';
    const POLL_MS = 20_000;
    const SETTINGS_ACTIVITY_IDS = ['watch-video', 'read-dsh-chats', 'view-photos', 'journal', 'contact-boss', 'explore'];

    const ZH = {
      'panel.label': '超级困的大肥鱼',
      title: '超级困的大肥鱼',
      subtitle: '一条住在电脑里、总在犯困的小鱼。她有自己的生活，也有自己的小记事本。',
      refresh: '刷新',
      refreshing: '刷新中…',
      refreshAria: '刷新大肥鱼的状态',
      updated: '更新于 {time}',
      loading: '正在悄悄看看大肥鱼…',
      loadErrorTitle: '没看到大肥鱼',
      loadErrorHint: '可能是宿主还没准备好，或者她正在打盹。',
      retry: '再试一次',
      staleWarning: '这次刷新没成功，下面是上次看到的内容：{message}',
      'tabs.label': '大肥鱼的小窝',
      'tab.status': '状态',
      'tab.notebook': '记事本',
      'tab.history': '历史记录',
      'tab.settings': '设置',
      'status.awake': '醒着',
      'status.sleeping': '睡着',
      'status.paused': '生活时钟暂停',
      'status.awake.cycle': '正在过自己的小生活：刷视频、翻照片、发呆，或者想老大。',
      'status.awake.chat': '正在和老大聊天。等安静下来，她就会慢慢犯困。',
      'status.awake.ready': '醒着，正准备开始一段新的小生活。',
      'status.paused.sleeping': '生活时钟暂停中；恢复后会继续睡到预定的时间。',
      'status.paused.awake': '生活时钟暂停中；恢复后继续醒着。',
      'status.sleep.fixed': '固定睡眠中',
      'status.sleep.alarm': '小睡中，闹钟响了就醒',
      'status.sleep.natural': '小睡中，睡够了自然醒',
      'now.eyebrow': '此刻的大肥鱼',
      'now.nextWake': '下一次醒来',
      'now.alarm': '闹钟',
      'now.phone': 'QQ 手机',
      'now.untilWake': '还要睡 {time}',
      'now.wakeAt': '预计 {date} 醒来',
      'now.fixedBadge': '固定睡眠 {start}–{end}',
      'now.awakeFor': '已经醒了 {time}',
      'now.dozeIn': '{time} 后会犯困',
      'now.source.alarm': '被自己的闹钟叫醒',
      'now.source.natural': '自然醒',
      'now.source.fixed': '固定睡眠结束',
      'now.source.manual': '被轻轻叫醒',
      'now.source.message': '被消息叫醒',
      'now.awakeNow': '还醒着',
      'now.awakeNowSub': '下次睡着后，白天小睡 {min}–{max} 分钟，或者自然醒。',
      'now.alarmAfterSleepSub': '{date} · {reason}',
      'now.alarm.fixedDesc': '固定睡眠到 {end} 结束，期间闹钟不会打断。',
      'now.alarm.naturalDesc': '没定闹钟，睡 {min}–{max} 分钟自然醒。',
      'now.alarm.noneTitle': '还没定闹钟',
      'now.alarm.noneSub': '下次睡着后自然醒（白天通常 {min}–{max} 分钟）。',
      'now.alarm.scheduledAt': '自己定的闹钟',
      'now.alarm.pendingAfterSleep': '下次睡着后生效',
      'phone.state.connected': '已接上老大的私聊',
      'phone.state.disabled': '已关闭',
      'phone.state.no-chat': '还没找到老大的私聊',
      'phone.state.ambiguous': '发现了多个私聊',
      'phone.state.not-found': '没找到匹配的私聊',
      'phone.desc.connected': '她可以用这台 QQ 手机主动找老大，老大的消息也会叫醒她。',
      'phone.desc.disabled': '手机已在插件配置中关闭。',
      'phone.desc.no-chat': '先在 DSH 里绑定 QQBot，再让老大发一条私聊消息。',
      'phone.desc.ambiguous': 'QQBot 里存了 {count} 个私聊，需要在插件配置里填 bossOpenId。',
      'phone.desc.not-found': '没有匹配 bossOpenId 的私聊，请检查插件配置。',
      'now.proactive.title': '今天的主动联系',
      'now.proactive.value': '{count} / {max} 条',
      'now.proactive.availableAt': '下一次可主动联系：{time}',
      'now.proactive.availableNow': '现在可以主动联系',
      'now.proactive.limit': '今天的额度已用完，明天再来',
      'now.proactive.none': '还没主动联系过',
      'detail.title': '生活节律与近况',
      'detail.fixedSleep': '固定睡眠',
      'detail.nap': '白天小睡',
      'detail.napValue': '{min}–{max} 分钟',
      'detail.idle': '聊天后犯困',
      'detail.idleValue': '{minutes} 分钟',
      'detail.maxActivity': '单次独处上限',
      'detail.maxActivityValue': '{minutes} 分钟',
      'detail.lastWake': '上次醒来',
      'detail.lastSleep': '上次入睡',
      'detail.lastActivity': '上次清醒结束',
      'detail.lastChat': '上次和老大说话',
      'detail.lastProactive': '上次主动联系',
      'detail.proactive': '今天主动联系',
      'detail.notebook': '记事本文件',
      'detail.timezone': '时区',
      'detail.lastError': '上次的小状况',
      'detail.activeSession': '正在进行的独处',
      'notebook.eyebrow': '所有会话共享的记忆',
      'notebook.title': '大肥鱼的记事本',
      'notebook.subtitle': '每次醒来，她都会先读这本记事本；睡前再把值得留住的事写回来。',
      'notebook.longTerm': '长期记忆',
      'notebook.diary': '生活记录',
      'notebook.newestFirst': '最新在上',
      'notebook.archive': '旧日记录',
      'notebook.archiveCount': '{count} 篇',
      'notebook.raw': '查看原始 Markdown',
      'notebook.path': '文件',
      'notebook.updated': '更新于 {time}',
      'notebook.chars': '{count} 个字符',
      'notebook.emptyTitle': '记事本还是空白的',
      'notebook.emptyHint': '等她下一次醒来，再去写点什么吧。',
      'notebook.diaryEmptyTitle': '生活记录还是空的',
      'notebook.diaryEmptyHint': '等她醒来写第一篇小记，这里就会热闹起来。',
      'notebook.longTermEmpty': '还没记下长期的事情。',
      'notebook.archiveEmpty': '旧日记录里还没有内容。',
      'history.eyebrow': '她生活里发生过的事',
      'history.title': '历史记录',
      'history.subtitle': '醒来、小记、聊天、手机消息和照料操作都按时间排在这里（最多显示最近 80 条）。',
      'history.emptyTitle': '还没有历史记录',
      'history.emptyHint': '等她醒来过几次、写几篇小记，这里就会慢慢长出来。',
      'kind.diary': '小记',
      'kind.wake': '醒来',
      'kind.interrupted': '打断',
      'kind.chat': '聊天',
      'kind.message': '手机',
      'kind.message-failed': '手机',
      'kind.alarm': '闹钟',
      'kind.sleep': '睡觉',
      'kind.command': '照料',
      'kind.error': '出错',
      'kind.auto-diary': '自动记录',
      'kind.read-chats': '看过聊天',
      'kind.photo': '照片',
      'now.energyBadge': '精力 {energy}/100',
      'now.energyRest': '精力 0，还在睡',
      'now.energyRestSub': '不会自动醒来活动；发条消息给她，回复完就会困。',
      'detail.energy': '精力值',
      'detail.energyValue': '{energy} / 100',
      'detail.idleImmediate': '回复完就困',
      'detail.noActivity': '不会自主活动',
      'settings.eyebrow': '大肥鱼的小旋钮',
      'settings.title': '设置',
      'settings.subtitle': '这里的修改会保存在本机，并作用于所有大肥鱼会话。',
      'settings.loading': '正在读取设置…',
      'settings.loadErrorTitle': '设置没读出来',
      'settings.loadErrorHint': '宿主可能还没准备好，稍后再试一次。',
      'settings.retry': '再试一次',
      'settings.loadErrorGeneric': '读取设置失败，请稍后再试。',
      'settings.persona.title': '全局人格提示词',
      'settings.persona.hint': '会追加到所有大肥鱼会话（自主清醒、QQ 聊天、/fish adopt 和 preset 会话）的内置人格后面；不会覆盖安全边界与生活规则。留空则使用默认人格。',
      'settings.persona.placeholder': '例如：说话再软一点，喜欢用“呀”结尾；记住我总爱忘了喝水……',
      'settings.persona.count': '{count} / {max} 字',
      'settings.energy.title': '精力值',
      'settings.energy.description': '精力越高越不容易困、能玩更久；越低越容易犯困，也会睡得更久。0 表示不会自主醒来活动，只能被消息叫醒，回复完就会困；30 是默认的“较为平均”；100 是非常活跃。',
      'settings.energy.value': '{value} / 100',
      'settings.energy.min': '0 · 只想睡觉',
      'settings.energy.mid': '30 · 平均',
      'settings.energy.max': '100 · 非常活跃',
      'settings.energy.previewTitle': '按当前精力值，她大概是这样的：',
      'settings.energy.effectActivity': '单次独处最长约 {minutes} 分钟',
      'settings.energy.effectIdle': '聊天安静后约 {time} 犯困',
      'settings.energy.effectNap': '自然小睡约 {min}–{max} 分钟',
      'settings.energy.effectWakes': '每小时内最多自主醒来 {count} 次',
      'settings.energy.zeroNote': '精力 0：不会自动醒来活动。可以给她发消息，回复完就会困；也可以手动把精力调高。',
      'settings.activities.title': '自主活动开关',
      'settings.activities.hint': '关闭后，大肥鱼就不能再主动进行这项活动。休息、发呆、写睡前小记和睡觉始终允许。工具类开关会在下一次醒来或新会话时完全生效。',
      'settings.activity.watch-video.label': '看视频',
      'settings.activity.watch-video.desc': '用隔离的无头浏览器看 B 站视频（含 B 站搜索），不会动老大的浏览器或键鼠。',
      'settings.activity.read-dsh-chats.label': '翻老大的 DSH 聊天记录',
      'settings.activity.read-dsh-chats.desc': '看最近 1～5 条聊天；每次清醒只能看一次，看完就困。',
      'settings.activity.view-photos.label': '翻图库照片',
      'settings.activity.view-photos.desc': '只随机挑老大用相机拍的照片（截图和保存的网图不算）；看过的地址会记进记录，还可以在鱼窝里预览。',
      'settings.activity.journal.label': '写随想 / 主动补记事本',
      'settings.activity.journal.desc': '自己动笔写点东西；醒来读记忆和 fish_finish_activity 的睡前小记不受影响。',
      'settings.activity.contact-boss.label': '主动找老大 / 分享',
      'settings.activity.contact-boss.desc': '通过 QQ 手机发消息、分享或发照片；直接回复老大的聊天不受影响，老大在忙时仍会被拦下。',
      'settings.activity.explore.label': '其它小探索',
      'settings.activity.explore.desc': '上网查资料、读本地文件（web_search / web_fetch / read / glob / grep）；关闭后这些工具下次醒来不会加载。',
      'settings.restNote': '休息、发呆、写睡前小记和睡觉永远允许，不需要开关。',
      'settings.save': '保存设置',
      'settings.saving': '保存中…',
      'settings.saved': '已保存，新设置已经生效。',
      'settings.unsaved': '有未保存的修改',
      'settings.saveError': '没保存成功，请检查设置后再试一次。',
      'settings.reset': '恢复默认',
      'settings.neverSaved': '还没保存过（使用默认值）',
      'settings.savedAt': '上次保存于 {time}',
      'settings.error.invalid-energy': '精力值必须是 0～100 的整数。',
      'settings.error.invalid-persona': '人格提示词太长了（最多 10000 字）。',
      'settings.error.generic': '保存失败，请检查设置后再试一次。',
      'photo.group': '看过的照片',
      'photo.open': '打开照片原图',
      'photo.alt': '大肥鱼看过的照片：{name}',
      'duration.soon': '马上',
      'duration.seconds': '{n} 秒',
      'duration.minutes': '{n} 分钟',
      'duration.hours': '{h} 小时',
      'duration.hoursMinutes': '{h} 小时 {m} 分钟',
      'duration.daysHours': '{d} 天 {h} 小时',
      'footer.auto': '每 20 秒自动刷新',
      'footer.source': '数据直接来自本机 Host',
      'footer.updated': '更新于 {time}',
      'common.paused': '暂停中',
      'common.dash': '—',
    };

    const EN = {
      'panel.label': 'Super-sleepy big fish',
      title: 'Super-sleepy big fish',
      subtitle: 'A sleepy little fish living on your computer. She has her own days — and her own little notebook.',
      refresh: 'Refresh',
      refreshing: 'Refreshing…',
      refreshAria: 'Refresh the fish status',
      updated: 'Updated {time}',
      loading: 'Looking in on the sleepy fish…',
      loadErrorTitle: "Couldn't see the fish",
      loadErrorHint: 'The Host may still be getting ready, or she may be dozing.',
      retry: 'Try again',
      staleWarning: 'This refresh failed; showing what we saw last: {message}',
      'tabs.label': 'The fish corner',
      'tab.status': 'Status',
      'tab.notebook': 'Notebook',
      'tab.history': 'History',
      'tab.settings': 'Settings',
      'status.awake': 'Awake',
      'status.sleeping': 'Asleep',
      'status.paused': 'Life clock paused',
      'status.awake.cycle': 'Off on a little adventure: watching videos, looking at photos, daydreaming, or missing the boss.',
      'status.awake.chat': 'Chatting with the boss. Once things quiet down, she will slowly get sleepy.',
      'status.awake.ready': 'Awake, about to start a new little day.',
      'status.paused.sleeping': 'The life clock is paused. When resumed, she will keep sleeping until the scheduled time.',
      'status.paused.awake': 'The life clock is paused. When resumed, she will keep staying awake.',
      'status.sleep.fixed': 'In fixed sleep',
      'status.sleep.alarm': 'Napping until her alarm rings',
      'status.sleep.natural': 'Napping until she wakes naturally',
      'now.eyebrow': 'The fish right now',
      'now.nextWake': 'Next wake',
      'now.alarm': 'Alarm',
      'now.phone': 'QQ phone',
      'now.untilWake': 'Asleep for {time} more',
      'now.wakeAt': 'Expected to wake at {date}',
      'now.fixedBadge': 'Fixed sleep {start}–{end}',
      'now.awakeFor': 'Awake for {time}',
      'now.dozeIn': 'Dozes off in {time}',
      'now.source.alarm': 'Woken by her own alarm',
      'now.source.natural': 'Natural wake',
      'now.source.fixed': 'Fixed sleep ended',
      'now.source.manual': 'Gently woken',
      'now.source.message': 'Woken by a message',
      'now.awakeNow': 'Still awake',
      'now.awakeNowSub': 'After she next falls asleep, a daytime nap lasts {min}–{max} minutes unless she sets an alarm.',
      'now.alarmAfterSleepSub': '{date} · {reason}',
      'now.alarm.fixedDesc': 'Fixed sleep ends at {end}; alarms do not interrupt it.',
      'now.alarm.naturalDesc': 'No alarm set; she wakes naturally after {min}–{max} minutes.',
      'now.alarm.noneTitle': 'No alarm set',
      'now.alarm.noneSub': 'She will wake naturally after her next sleep (usually {min}–{max} minutes in the daytime).',
      'now.alarm.scheduledAt': 'Self-set alarm',
      'now.alarm.pendingAfterSleep': 'Takes effect after she next sleeps',
      'phone.state.connected': 'Connected to the boss chat',
      'phone.state.disabled': 'Turned off',
      'phone.state.no-chat': 'No boss chat found',
      'phone.state.ambiguous': 'Several private chats found',
      'phone.state.not-found': 'No matching private chat',
      'phone.desc.connected': 'She can reach out through QQ, and your messages will wake her.',
      'phone.desc.disabled': 'The phone is disabled in the plugin config.',
      'phone.desc.no-chat': 'Bind QQBot in DSH, then send the bot a private message.',
      'phone.desc.ambiguous': 'QQBot has {count} private chats; set bossOpenId in the plugin config.',
      'phone.desc.not-found': 'No private chat matches bossOpenId. Check the plugin config.',
      'now.proactive.title': "Today's proactive messages",
      'now.proactive.value': '{count} / {max}',
      'now.proactive.availableAt': 'Next proactive contact allowed at {time}',
      'now.proactive.availableNow': 'She can reach out now',
      'now.proactive.limit': 'Today’s quota is used up; more tomorrow',
      'now.proactive.none': 'No proactive messages yet',
      'detail.title': 'Rhythm and recent life',
      'detail.fixedSleep': 'Fixed sleep',
      'detail.nap': 'Daytime nap',
      'detail.napValue': '{min}–{max} minutes',
      'detail.idle': 'Dozes after chatting',
      'detail.idleValue': '{minutes} min',
      'detail.maxActivity': 'Max solo time',
      'detail.maxActivityValue': '{minutes} min',
      'detail.lastWake': 'Last woke',
      'detail.lastSleep': 'Last fell asleep',
      'detail.lastActivity': 'Last solo time ended',
      'detail.lastChat': 'Last boss message',
      'detail.lastProactive': 'Last proactive contact',
      'detail.proactive': 'Proactive contact today',
      'detail.activeSession': 'Current solo time',
      'detail.notebook': 'Notebook file',
      'detail.lastError': 'Last hiccup',
      'detail.timezone': 'Time zone',
      'notebook.eyebrow': 'Memory shared by every session',
      'notebook.title': "The fish's notebook",
      'notebook.subtitle': 'Every time she wakes, she reads this first, and writes back what is worth keeping before bed.',
      'notebook.longTerm': 'Long-term memory',
      'notebook.diary': 'Life entries',
      'notebook.newestFirst': 'Newest first',
      'notebook.archive': 'Older entries',
      'notebook.archiveCount': '{count} entries',
      'notebook.raw': 'View raw Markdown',
      'notebook.path': 'File',
      'notebook.updated': 'Updated {time}',
      'notebook.chars': '{count} characters',
      'notebook.emptyTitle': 'The notebook is still empty',
      'notebook.emptyHint': 'Wait for her next wake to write something.',
      'notebook.diaryEmptyTitle': 'No life entries yet',
      'notebook.diaryEmptyHint': 'Once she wakes and writes her first note, this will fill up.',
      'notebook.longTermEmpty': 'Nothing kept in long-term memory yet.',
      'notebook.archiveEmpty': 'No older entries yet.',
      'history.eyebrow': 'What has happened in her life',
      'history.title': 'History',
      'history.subtitle': 'Wakes, notes, chats, phone messages and care actions appear here in time order (latest 80).',
      'history.emptyTitle': 'No history yet',
      'history.emptyHint': 'Wake a few times, write a few notes, and this timeline will grow.',
      'kind.diary': 'Note',
      'kind.wake': 'Wake',
      'kind.interrupted': 'Interrupted',
      'kind.chat': 'Chat',
      'kind.message': 'Phone',
      'kind.message-failed': 'Phone',
      'kind.alarm': 'Alarm',
      'kind.sleep': 'Sleep',
      'kind.command': 'Care',
      'kind.error': 'Error',
      'kind.auto-diary': 'Auto note',
      'kind.read-chats': 'Chat peek',
      'kind.photo': 'Photo',
      'now.energyBadge': 'Energy {energy}/100',
      'now.energyRest': 'Energy 0 · still sleeping',
      'now.energyRestSub': 'No autonomous wake-ups; send a message and she will get sleepy right after replying.',
      'detail.energy': 'Energy',
      'detail.energyValue': '{energy} / 100',
      'detail.idleImmediate': 'Sleepy right after replying',
      'detail.noActivity': 'No autonomous activity',
      'settings.eyebrow': 'Little knobs for the fish',
      'settings.title': 'Settings',
      'settings.subtitle': 'Changes are saved on this computer and apply to every fish session.',
      'settings.loading': 'Loading settings…',
      'settings.loadErrorTitle': "Couldn't load settings",
      'settings.loadErrorHint': 'The Host may still be getting ready. Try again in a moment.',
      'settings.retry': 'Try again',
      'settings.loadErrorGeneric': 'Could not load settings. Please try again.',
      'settings.persona.title': 'Global persona prompt',
      'settings.persona.hint': 'Appended after the built-in personality in every fish session (autonomous wakes, QQ chats, /fish adopt and preset sessions). It never replaces the safety boundaries or life rules. Leave empty for the default personality.',
      'settings.persona.placeholder': 'e.g. Speak a little softer, end sentences with “ya”, and remember that I always forget to drink water…',
      'settings.persona.count': '{count} / {max} chars',
      'settings.energy.title': 'Energy',
      'settings.energy.description': 'Higher energy means she gets sleepy less easily and can play longer; lower energy makes her tire faster and nap longer. 0 means no autonomous wake-ups: she can only be woken by a message and gets sleepy right after replying. 30 is the balanced default; 100 is very active.',
      'settings.energy.value': '{value} / 100',
      'settings.energy.min': '0 · just sleepy',
      'settings.energy.mid': '30 · balanced',
      'settings.energy.max': '100 · very active',
      'settings.energy.previewTitle': 'With this energy, she roughly looks like this:',
      'settings.energy.effectActivity': 'Solo time up to about {minutes} min',
      'settings.energy.effectIdle': 'Dozes off about {time} after a chat goes quiet',
      'settings.energy.effectNap': 'Natural nap about {min}–{max} min',
      'settings.energy.effectWakes': 'Up to {count} autonomous wakes per hour',
      'settings.energy.zeroNote': 'Energy 0: no autonomous wake-ups. Send her a message and she will sleep again right after replying; you can also raise her energy again.',
      'settings.activities.title': 'Autonomous activity switches',
      'settings.activities.hint': 'When an activity is off, she cannot start it. Resting, daydreaming, bedtime notes and sleeping are always allowed. Tool-type switches take full effect on her next wake or a new session.',
      'settings.activity.watch-video.label': 'Watch videos',
      'settings.activity.watch-video.desc': 'Watch Bilibili videos (including Bilibili search) in an isolated headless browser. Your browser, mouse and keyboard are never touched.',
      'settings.activity.read-dsh-chats.label': 'Read the boss DSH chats',
      'settings.activity.read-dsh-chats.desc': 'Peek at the latest 1–5 chat messages; only once per wake, and it makes her sleepy.',
      'settings.activity.view-photos.label': 'Browse the photo library',
      'settings.activity.view-photos.desc': 'Pick only camera photos taken by the boss (screenshots and saved web images are skipped); viewed addresses are recorded and previewed in the fish corner.',
      'settings.activity.journal.label': 'Write musings / add notebook notes',
      'settings.activity.journal.desc': 'Voluntarily write her own notes. Reading memory at wake-up and the bedtime summary from fish_finish_activity are not affected.',
      'settings.activity.contact-boss.label': 'Reach out to the boss / share',
      'settings.activity.contact-boss.desc': 'Send messages, shares or photos through the QQ phone. Direct replies to the boss are unaffected, and messages are still blocked while the boss is working.',
      'settings.activity.explore.label': 'Other little explorations',
      'settings.activity.explore.desc': 'Web research and local file reading (web_search, web_fetch, read, glob, grep). When off, these tools are not loaded on her next wake.',
      'settings.restNote': 'Resting, daydreaming, bedtime notes and sleeping are always allowed and need no switch.',
      'settings.save': 'Save settings',
      'settings.saving': 'Saving…',
      'settings.saved': 'Saved. The new settings are active.',
      'settings.unsaved': 'Unsaved changes',
      'settings.saveError': 'Could not save. Check the settings and try again.',
      'settings.reset': 'Restore defaults',
      'settings.neverSaved': 'Not saved yet (defaults in use)',
      'settings.savedAt': 'Last saved {time}',
      'settings.error.invalid-energy': 'Energy must be an integer from 0 to 100.',
      'settings.error.invalid-persona': 'The persona prompt is too long (maximum 10000 characters).',
      'settings.error.generic': 'Could not save. Check the settings and try again.',
      'photo.group': 'Viewed photos',
      'photo.open': 'Open original photo',
      'photo.alt': 'A photo viewed by the fish: {name}',
      'duration.soon': 'any moment',
      'duration.seconds': '{n}s',
      'duration.minutes': '{n} min',
      'duration.hours': '{h}h',
      'duration.hoursMinutes': '{h}h {m}m',
      'duration.daysHours': '{d}d {h}h',
      'footer.auto': 'Auto-refreshes every 20 seconds',
      'footer.source': 'Data comes directly from the local Host',
      'footer.updated': 'Updated {time}',
      'common.paused': 'Paused',
      'common.dash': '—',
    };

    const CSS = `
      .fish-ui-page {
        height: 100%;
        overflow-y: auto;
        background: var(--dsw-alias-bg-base);
        color: var(--dsw-alias-label-primary);
        font-size: 14px;
        line-height: 1.6;
      }
      .fish-ui-inner {
        box-sizing: border-box;
        width: 100%;
        max-width: 1000px;
        margin: 0 auto;
        padding: 0 clamp(20px, 4vw, 48px) 48px;
      }
      .fish-ui-header {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 20px;
        padding-top: 28px;
        margin-bottom: 18px;
      }
      [data-platform='darwin'] .fish-ui-page .fish-ui-header {
        padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px));
      }
      .fish-ui-brand { display: flex; align-items: center; gap: 14px; min-width: 0; }
      .fish-ui-logo {
        display: grid;
        flex: none;
        place-items: center;
        width: 52px;
        height: 52px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 18px;
        background: var(--dsw-alias-bg-layer-1);
      }
      .fish-ui-title {
        margin: 0;
        font-size: 22px;
        font-weight: 600;
        line-height: 1.3;
        letter-spacing: -0.02em;
      }
      .fish-ui-subtitle {
        margin: 4px 0 0;
        color: var(--dsw-alias-label-secondary);
        font-size: 13px;
        line-height: 1.55;
        overflow-wrap: anywhere;
      }
      .fish-ui-header-tools {
        display: flex;
        flex: none;
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-end;
        gap: 10px;
      }
      .fish-ui-status {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        min-height: 28px;
        padding: 3px 10px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 999px;
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        font-weight: 600;
        line-height: 1.4;
        white-space: nowrap;
      }
      .fish-ui-status[data-phase='awake'] {
        color: var(--dsw-alias-state-success-primary);
        border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 30%, var(--dsw-alias-border-l1));
        background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 9%, var(--dsw-alias-bg-layer-1));
      }
      .fish-ui-status[data-phase='sleeping'] {
        color: var(--dsw-alias-brand-primary);
        border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 30%, var(--dsw-alias-border-l1));
        background: color-mix(in srgb, var(--dsw-alias-brand-primary) 9%, var(--dsw-alias-bg-layer-1));
      }
      .fish-ui-status[data-phase='paused'] {
        color: var(--dsw-alias-state-warn-primary);
        border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 30%, var(--dsw-alias-border-l1));
        background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 9%, var(--dsw-alias-bg-layer-1));
      }
      .fish-ui-status-dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
      .fish-ui-refresh {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 32px;
        padding: 0 12px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 10px;
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-primary);
        font: inherit;
        font-size: 13px;
        line-height: 1.4;
        cursor: pointer;
      }
      .fish-ui-refresh:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
      .fish-ui-refresh:disabled { cursor: default; opacity: 0.62; }
      .fish-ui-refresh:focus-visible, .fish-ui-tab:focus-visible, .fish-ui-button:focus-visible, .fish-ui-details-toggle > summary:focus-visible {
        outline: 2px solid var(--dsw-alias-brand-primary);
        outline-offset: 2px;
      }
      .fish-ui-spin { animation: fish-ui-rotate 0.9s linear infinite; }
      @keyframes fish-ui-rotate { to { transform: rotate(360deg); } }
      @media (prefers-reduced-motion: reduce) { .fish-ui-spin, .fish-ui-spinner { animation: none !important; } }
      .fish-ui-tabs-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 18px; }
      .fish-ui-tabs {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        max-width: 100%;
        padding: 4px;
        overflow-x: auto;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 13px;
        background: var(--dsw-alias-bg-layer-1);
      }
      .fish-ui-tab {
        flex: none;
        padding: 6px 14px;
        border: 0;
        border-radius: 9px;
        background: transparent;
        color: var(--dsw-alias-label-secondary);
        font: inherit;
        font-size: 13px;
        font-weight: 500;
        line-height: 1.5;
        cursor: pointer;
      }
      .fish-ui-tab:hover { color: var(--dsw-alias-label-primary); }
      .fish-ui-tab[aria-selected='true'] {
        background: var(--dsw-alias-bg-base);
        color: var(--dsw-alias-label-primary);
        box-shadow: 0 0 0 1px var(--dsw-alias-border-l1);
      }
      .fish-ui-panel { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
      .fish-ui-grid { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(250px, 1fr); gap: 14px; align-items: stretch; }
      .fish-ui-side { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
      .fish-ui-card {
        min-width: 0;
        padding: 18px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 16px;
        background: var(--dsw-alias-bg-layer-1);
      }
      .fish-ui-now { display: flex; flex-direction: column; gap: 14px; }
      .fish-ui-now-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
      .fish-ui-eyebrow {
        margin: 0;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        font-weight: 600;
        line-height: 1.5;
        letter-spacing: 0.04em;
      }
      .fish-ui-now-title {
        margin: 0;
        font-size: 28px;
        font-weight: 600;
        line-height: 1.25;
        letter-spacing: -0.02em;
      }
      .fish-ui-now-desc {
        margin: 0;
        color: var(--dsw-alias-label-primary);
        font-size: 14px;
        line-height: 1.7;
        overflow-wrap: anywhere;
      }
      .fish-ui-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: auto; padding-top: 4px; }
      .fish-ui-chip {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        max-width: 100%;
        padding: 6px 10px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 10px;
        background: var(--dsw-alias-bg-layer-2);
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        line-height: 1.45;
        overflow-wrap: anywhere;
      }
      .fish-ui-mini { padding: 15px 16px; }
      .fish-ui-mini-head {
        display: flex;
        align-items: center;
        gap: 7px;
        margin: 0 0 8px;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        font-weight: 600;
        line-height: 1.4;
      }
      .fish-ui-big {
        font-size: 24px;
        font-weight: 600;
        line-height: 1.25;
        letter-spacing: -0.01em;
        font-variant-numeric: tabular-nums;
        overflow-wrap: anywhere;
      }
      .fish-ui-muted {
        margin: 6px 0 0;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        line-height: 1.6;
        overflow-wrap: anywhere;
      }
      .fish-ui-card-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px 14px;
        margin-bottom: 6px;
      }
      .fish-ui-section-title {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 0;
        font-size: 15px;
        font-weight: 600;
        line-height: 1.5;
      }
      .fish-ui-section-head { display: flex; flex-direction: column; gap: 4px; }
      .fish-ui-section-head h2 { margin: 0; font-size: 20px; font-weight: 600; line-height: 1.35; letter-spacing: -0.01em; }
      .fish-ui-section-head p { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 1.65; }
      .fish-ui-count { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.5; white-space: nowrap; }
      .fish-ui-details {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        gap: 0 28px;
        margin: 8px 0 0;
      }
      .fish-ui-detail {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 16px;
        min-width: 0;
        padding: 10px 0;
        border-bottom: 1px solid var(--dsw-alias-border-l1);
        font-size: 13px;
        line-height: 1.6;
      }
      .fish-ui-detail dt { flex: none; max-width: 46%; color: var(--dsw-alias-label-secondary); }
      .fish-ui-detail dd {
        min-width: 0;
        margin: 0;
        text-align: right;
        font-variant-numeric: tabular-nums;
        overflow-wrap: anywhere;
      }
      .fish-ui-detail[data-error='true'] dd { color: var(--dsw-alias-state-error-primary); }
      .fish-ui-pathbar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px 10px;
        padding: 10px 14px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 12px;
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        line-height: 1.6;
      }
      .fish-ui-pathbar code {
        color: var(--dsw-alias-label-primary);
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 12px;
        white-space: normal;
        overflow-wrap: anywhere;
      }
      .fish-ui-longterm { display: flex; flex-direction: column; gap: 8px; margin: 8px 0 0; padding: 0; list-style: none; }
      .fish-ui-longterm li {
        position: relative;
        padding-left: 15px;
        color: var(--dsw-alias-label-primary);
        font-size: 13px;
        line-height: 1.7;
        overflow-wrap: anywhere;
      }
      .fish-ui-longterm li::before {
        position: absolute;
        top: 0.75em;
        left: 1px;
        width: 5px;
        height: 5px;
        border-radius: 50%;
        background: var(--dsw-alias-brand-primary);
        content: '';
      }
      .fish-ui-diary-list { display: flex; flex-direction: column; gap: 12px; margin-top: 10px; }
      .fish-ui-diary-entry {
        padding: 14px 16px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 13px;
        background: var(--dsw-alias-bg-base);
      }
      .fish-ui-diary-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 6px; }
      .fish-ui-diary-title { margin: 0; font-size: 14px; font-weight: 600; line-height: 1.55; overflow-wrap: anywhere; }
      .fish-ui-diary-time { flex: none; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.55; font-variant-numeric: tabular-nums; }
      .fish-ui-diary-text {
        margin: 0;
        color: var(--dsw-alias-label-primary);
        font-size: 13px;
        line-height: 1.75;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }
      .fish-ui-details-toggle {
        padding: 0 14px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 12px;
        background: var(--dsw-alias-bg-layer-1);
      }
      .fish-ui-details-toggle > summary {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 11px 0;
        color: var(--dsw-alias-label-secondary);
        font-size: 13px;
        font-weight: 500;
        line-height: 1.5;
        list-style: none;
        cursor: pointer;
      }
      .fish-ui-details-toggle > summary::-webkit-details-marker { display: none; }
      .fish-ui-details-toggle > summary::after { content: '＋'; flex: none; font-size: 13px; }
      .fish-ui-details-toggle[open] > summary::after { content: '－'; }
      .fish-ui-raw {
        max-height: 440px;
        margin: 0 -14px;
        padding: 14px;
        overflow: auto;
        border-top: 1px solid var(--dsw-alias-border-l1);
        color: var(--dsw-alias-label-secondary);
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 12px;
        line-height: 1.7;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }
      .fish-ui-archive-body { padding: 2px 0 14px; border-top: 1px solid var(--dsw-alias-border-l1); }
      .fish-ui-history { display: flex; flex-direction: column; gap: 2px; }
      .fish-ui-day {
        margin: 16px 0 8px;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        font-weight: 600;
        line-height: 1.5;
      }
      .fish-ui-day:first-child { margin-top: 0; }
      .fish-ui-event {
        position: relative;
        margin-left: 5px;
        padding: 0 0 17px 20px;
        border-left: 1px solid var(--dsw-alias-border-l1);
      }
      .fish-ui-event:last-child { padding-bottom: 0; border-left-color: transparent; }
      .fish-ui-event::before {
        position: absolute;
        top: 6px;
        left: -5px;
        width: 9px;
        height: 9px;
        border: 2px solid var(--dsw-alias-bg-layer-1);
        border-radius: 50%;
        background: var(--dsw-alias-state-idle-primary);
        box-sizing: content-box;
        content: '';
      }
      .fish-ui-event[data-kind='diary']::before, .fish-ui-event[data-kind='message']::before, .fish-ui-event[data-kind='sleep']::before, .fish-ui-event[data-kind='read-chats']::before, .fish-ui-event[data-kind='photo']::before { background: var(--dsw-alias-brand-primary); }
      .fish-ui-event[data-kind='wake']::before, .fish-ui-event[data-kind='chat']::before { background: var(--dsw-alias-state-success-primary); }
      .fish-ui-event[data-kind='alarm']::before, .fish-ui-event[data-kind='interrupted']::before { background: var(--dsw-alias-state-warn-primary); }
      .fish-ui-event[data-kind='error']::before, .fish-ui-event[data-kind='message-failed']::before { background: var(--dsw-alias-state-error-primary); }
      .fish-ui-event-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 2px; }
      .fish-ui-event-kind { color: var(--dsw-alias-label-secondary); font-size: 11px; font-weight: 600; line-height: 1.6; letter-spacing: 0.03em; }
      .fish-ui-event-time { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.5; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .fish-ui-event-title { margin: 0; font-size: 14px; font-weight: 600; line-height: 1.55; overflow-wrap: anywhere; }
      .fish-ui-event-detail {
        margin: 4px 0 0;
        color: var(--dsw-alias-label-secondary);
        font-size: 13px;
        line-height: 1.7;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }
      .fish-ui-photo-strip {
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
        margin-top: 10px;
      }
      .fish-ui-photo-link {
        display: flex;
        flex-direction: column;
        gap: 4px;
        width: 128px;
        min-width: 0;
        color: var(--dsw-alias-label-secondary);
        font-size: 11px;
        line-height: 1.45;
        text-decoration: none;
      }
      .fish-ui-photo-thumb {
        display: block;
        width: 128px;
        height: 96px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 10px;
        background: var(--dsw-alias-bg-layer-2);
        object-fit: cover;
      }
      .fish-ui-photo-link:hover .fish-ui-photo-thumb { border-color: var(--dsw-alias-border-l2); }
      .fish-ui-photo-link:focus-visible {
        outline: 2px solid var(--dsw-alias-brand-primary);
        outline-offset: 2px;
        border-radius: 10px;
      }
      .fish-ui-photo-link[data-broken='true'] .fish-ui-photo-thumb { display: none; }
      .fish-ui-photo-name {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .fish-ui-empty {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 5px;
        padding: 28px 16px;
        text-align: center;
        color: var(--dsw-alias-label-secondary);
      }
      .fish-ui-empty-title { color: var(--dsw-alias-label-primary); font-size: 14px; font-weight: 600; }
      .fish-ui-empty p { margin: 0; font-size: 13px; line-height: 1.65; }
      .fish-ui-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 10px;
        min-height: 280px;
        padding: 28px 20px;
        border: 1px dashed var(--dsw-alias-border-l2);
        border-radius: 16px;
        color: var(--dsw-alias-label-secondary);
        text-align: center;
      }
      .fish-ui-state-title { margin: 4px 0 0; color: var(--dsw-alias-label-primary); font-size: 16px; font-weight: 600; line-height: 1.5; }
      .fish-ui-state p { max-width: 430px; margin: 0; font-size: 13px; line-height: 1.65; overflow-wrap: anywhere; }
      .fish-ui-spinner {
        width: 24px;
        height: 24px;
        border: 2px solid var(--dsw-alias-border-l2);
        border-top-color: var(--dsw-alias-brand-primary);
        border-radius: 50%;
        animation: fish-ui-rotate 0.9s linear infinite;
      }
      .fish-ui-button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        min-height: 32px;
        padding: 0 14px;
        border: 1px solid var(--dsw-alias-border-l2);
        border-radius: 10px;
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-primary);
        font: inherit;
        font-size: 13px;
        cursor: pointer;
      }
      .fish-ui-button:hover { background: var(--dsw-alias-bg-layer-2); }
      .fish-ui-stale {
        padding: 10px 14px;
        margin-bottom: 14px;
        border: 1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 35%, var(--dsw-alias-border-l1));
        border-radius: 12px;
        background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 8%, var(--dsw-alias-bg-layer-1));
        color: var(--dsw-alias-label-primary);
        font-size: 12px;
        line-height: 1.6;
        overflow-wrap: anywhere;
      }
      .fish-ui-footer {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px 12px;
        margin-top: 18px;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        line-height: 1.6;
      }
      .fish-ui-footer-dot { width: 3px; height: 3px; border-radius: 50%; background: currentColor; opacity: 0.7; }
      .fish-ui-settings { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
      .fish-ui-textarea {
        box-sizing: border-box;
        width: 100%;
        min-height: 150px;
        margin-top: 14px;
        padding: 12px 14px;
        resize: vertical;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 12px;
        background: var(--dsw-alias-bg-base);
        color: var(--dsw-alias-label-primary);
        font: inherit;
        font-size: 13px;
        line-height: 1.7;
      }
      .fish-ui-textarea::placeholder { color: var(--dsw-alias-label-secondary); opacity: 0.76; }
      .fish-ui-textarea:focus-visible, .fish-ui-range:focus-visible, .fish-ui-switch:focus-visible {
        outline: 2px solid var(--dsw-alias-brand-primary);
        outline-offset: 2px;
      }
      .fish-ui-field-meta {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        gap: 4px 12px;
        margin-top: 6px;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        line-height: 1.5;
      }
      .fish-ui-field-meta[data-over='true'] { color: var(--dsw-alias-state-error-primary); }
      .fish-ui-energy-head {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 14px;
        flex-wrap: wrap;
      }
      .fish-ui-energy-value {
        font-size: 28px;
        font-weight: 600;
        line-height: 1.2;
        letter-spacing: -0.01em;
        font-variant-numeric: tabular-nums;
      }
      .fish-ui-range {
        width: 100%;
        margin: 14px 0 4px;
        accent-color: var(--dsw-alias-brand-primary);
        cursor: pointer;
      }
      .fish-ui-range:disabled { cursor: default; opacity: 0.6; }
      .fish-ui-range-labels {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        line-height: 1.5;
      }
      .fish-ui-effect-list {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin: 12px 0 0;
        padding: 0;
        list-style: none;
      }
      .fish-ui-effect-list li {
        padding: 5px 9px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 8px;
        background: var(--dsw-alias-bg-base);
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        line-height: 1.5;
        overflow-wrap: anywhere;
      }
      .fish-ui-settings-note {
        margin: 12px 0 0;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        line-height: 1.65;
      }
      .fish-ui-switch-list { display: flex; flex-direction: column; margin-top: 6px; }
      .fish-ui-switch-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 18px;
        padding: 13px 0;
        border-top: 1px solid var(--dsw-alias-border-l1);
      }
      .fish-ui-switch-row:first-child { border-top: 0; }
      .fish-ui-switch-copy { min-width: 0; }
      .fish-ui-switch-title { margin: 0; font-size: 13px; font-weight: 600; line-height: 1.55; }
      .fish-ui-switch-desc {
        margin: 3px 0 0;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        line-height: 1.65;
        overflow-wrap: anywhere;
      }
      .fish-ui-switch {
        position: relative;
        flex: none;
        width: 38px;
        height: 22px;
        padding: 0;
        border: 1px solid var(--dsw-alias-border-l2);
        border-radius: 999px;
        background: var(--dsw-alias-bg-layer-2);
        cursor: pointer;
        transition: background 0.15s ease, border-color 0.15s ease;
      }
      .fish-ui-switch-thumb {
        position: absolute;
        top: 2px;
        left: 2px;
        width: 16px;
        height: 16px;
        border-radius: 50%;
        background: var(--dsw-alias-label-secondary);
        transition: transform 0.15s ease, background 0.15s ease;
      }
      .fish-ui-switch[aria-checked='true'] {
        border-color: var(--dsw-alias-brand-primary);
        background: var(--dsw-alias-brand-primary);
      }
      .fish-ui-switch[aria-checked='true'] .fish-ui-switch-thumb {
        transform: translateX(16px);
        background: var(--dsw-alias-bg-base);
      }
      .fish-ui-switch:disabled { opacity: 0.55; cursor: default; }
      .fish-ui-settings-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 10px;
        margin-top: 16px;
      }
      .fish-ui-settings-status {
        flex: 1 1 240px;
        min-width: 0;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        line-height: 1.5;
        text-align: right;
        overflow-wrap: anywhere;
      }
      .fish-ui-settings-status[data-error='true'] { color: var(--dsw-alias-state-error-primary); }
      .fish-ui-settings-status[data-saved='true'] { color: var(--dsw-alias-state-success-primary); }
      .fish-ui-button-primary {
        border-color: var(--dsw-alias-brand-primary);
        background: var(--dsw-alias-brand-primary);
        color: var(--dsw-alias-bg-base);
      }
      .fish-ui-button-primary:hover:not(:disabled) {
        background: color-mix(in srgb, var(--dsw-alias-brand-primary) 86%, var(--dsw-alias-label-primary));
      }
      .fish-ui-button:disabled { cursor: default; opacity: 0.55; }
      @media (prefers-reduced-motion: reduce) {
        .fish-ui-switch, .fish-ui-switch-thumb { transition: none; }
      }
      @media (max-width: 760px) {
        .fish-ui-header { align-items: flex-start; flex-direction: column; gap: 12px; }
        .fish-ui-header-tools { justify-content: flex-start; }
        .fish-ui-grid { grid-template-columns: minmax(0, 1fr); }
        .fish-ui-details { grid-template-columns: minmax(0, 1fr); }
        .fish-ui-now-title { font-size: 24px; }
        .fish-ui-settings-status { flex-basis: 100%; text-align: left; }
      }
      @media (max-width: 480px) {
        .fish-ui-inner { padding-right: 16px; padding-left: 16px; }
        .fish-ui-card { padding: 14px; }
        .fish-ui-mini { padding: 13px 14px; }
        .fish-ui-logo { width: 44px; height: 44px; border-radius: 14px; }
        .fish-ui-title { font-size: 20px; }
        .fish-ui-brand { gap: 10px; }
        .fish-ui-big { font-size: 21px; }
      }
    `;

    function FishGlyph({ size = 18 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 36 36', fill: 'none',
        stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': 'true',
      },
      h('path', { d: 'M9.4 18.2c1.2-5.4 5.4-8.6 11-8.6 5 0 8.8 3.4 9.4 8.6-.6 5.3-4.5 8.7-9.6 8.7-5.4 0-9.6-3.2-10.8-8.7Z' }),
      h('path', { d: 'M9.3 18.2c-2.5.1-4.8-1.5-6.7-4.8 1 3.3.6 5.7-1 8.3 2.8-.8 5.2-1.3 7.5-1.7' }),
      h('path', { d: 'M22.3 17.2c1.1.9 2.4.9 3.5.1' }),
      h('path', { d: 'M24 5.2h2.7L24 8h2.7' }));
    }

    function FishLogo({ size = 38 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 36 36', 'aria-hidden': 'true',
      },
      h('defs', null,
        h('linearGradient', { id: 'fish-ui-logo-body', x1: '11', y1: '10', x2: '29', y2: '27', gradientUnits: 'userSpaceOnUse' },
          h('stop', { offset: '0', stopColor: '#7BA5FF' }),
          h('stop', { offset: '1', stopColor: '#4267F1' })),
        h('linearGradient', { id: 'fish-ui-logo-tail', x1: '3', y1: '13', x2: '11', y2: '24', gradientUnits: 'userSpaceOnUse' },
          h('stop', { offset: '0', stopColor: '#9AB9FF' }),
          h('stop', { offset: '1', stopColor: '#6B90FA' }))),
      h('path', { d: 'M11.2 18.6c-2.7.1-5.3-1.9-7.4-5.6 1.1 3.7.6 6.4-1.1 9.2 3.1-.9 5.9-1.5 8.6-1.9Z', fill: 'url(#fish-ui-logo-tail)' }),
      h('path', { d: 'M20.2 10.4c-.3-2 .7-3.4 2.4-4.4-.1 1.7.5 2.7 1.4 3.6Z', fill: '#6E97FC' }),
      h('path', { d: 'M29.1 18.3c0-4.8-4-8.3-9.6-8.3-5.4 0-9.5 3.2-10.1 8.3.6 5.2 5 8.6 10.2 8.6 5.5 0 9.5-3.6 9.5-8.6Z', fill: 'url(#fish-ui-logo-body)' }),
      h('path', { d: 'M14.2 22.8c2 1.8 5.5 2.5 8.6 1.4-.7 1.9-2.6 3-5 3-2.1 0-3.4-1-4.5-2.4Z', fill: '#D9E6FF', opacity: '0.42' }),
      h('path', { d: 'M17.6 19.1c1.9.9 2.7 2.3 3 4.1-2-.2-3.6-1.2-4.6-3Z', fill: '#5D83F7' }),
      h('path', { d: 'M21.6 17.3c1.1 1 2.5 1 3.6.1', fill: 'none', stroke: '#15317F', strokeWidth: '1.45', strokeLinecap: 'round' }),
      h('path', { d: 'M25.5 21.7c.9.6 1.8.5 2.5-.1', fill: 'none', stroke: '#23419C', strokeWidth: '1.15', strokeLinecap: 'round' }),
      h('circle', { cx: '25', cy: '19.7', r: '1.2', fill: '#FFA6C1', opacity: '0.58' }),
      h('path', { d: 'M25.6 4.4h2.8l-2.8 3.1h2.8', fill: 'none', stroke: '#6D8DF7', strokeWidth: '1.25', strokeLinecap: 'round', strokeLinejoin: 'round' }),
      h('path', { d: 'M29.3 8.6h2.2l-2.2 2.5h2.2', fill: 'none', stroke: '#89A4FA', strokeWidth: '1.05', strokeLinecap: 'round', strokeLinejoin: 'round' }));
    }

    function SvgIcon({ size = 16, children }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
      }, children);
    }
    function IconRefresh({ size = 15 }) {
      return h(SvgIcon, { size }, h('path', { d: 'M20 11a8 8 0 1 0-2.34 5.66' }), h('path', { d: 'M20 4v7h-7' }));
    }
    function IconMoon({ size = 15 }) {
      return h(SvgIcon, { size }, h('path', { d: 'M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.5 8.5 0 1 0 20.5 14.2Z' }));
    }
    function IconBell({ size = 15 }) {
      return h(SvgIcon, { size }, h('path', { d: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9' }), h('path', { d: 'M10 21h4' }));
    }
    function IconPhone({ size = 15 }) {
      return h(SvgIcon, { size }, h('rect', { x: '6.5', y: '2.5', width: '11', height: '19', rx: '2.2' }), h('path', { d: 'M10.5 18.5h3' }));
    }

    function duration(ms, t) {
      const total = Math.max(0, Math.round(ms / 1000));
      if (total < 1) return t('duration.soon');
      if (total < 60) return t('duration.seconds', { n: total });
      const minutes = Math.floor(total / 60);
      if (minutes < 60) return t('duration.minutes', { n: minutes });
      const hours = Math.floor(minutes / 60);
      const rest = minutes % 60;
      if (hours < 24) return rest === 0 ? t('duration.hours', { h: hours }) : t('duration.hoursMinutes', { h: hours, m: rest });
      return t('duration.daysHours', { d: Math.floor(hours / 24), h: hours % 24 });
    }

    function tagOf(localeId) { return localeId === 'zh' ? 'zh-CN' : 'en-US'; }
    function formatClock(ms, localeId, timeZone, withSeconds = false) {
      if (!Number.isFinite(ms)) return '—';
      try {
        return new Intl.DateTimeFormat(tagOf(localeId), {
          timeZone, hour: '2-digit', minute: '2-digit', ...(withSeconds ? { second: '2-digit' } : {}), hourCycle: 'h23',
        }).format(new Date(ms));
      } catch {
        return new Date(ms).toLocaleTimeString();
      }
    }
    function formatDate(ms, localeId, timeZone, long = false) {
      if (!Number.isFinite(ms)) return '—';
      try {
        return new Intl.DateTimeFormat(tagOf(localeId), {
          timeZone, month: long ? 'long' : 'numeric', day: 'numeric',
          ...(long ? { year: 'numeric', weekday: 'short' } : { weekday: 'short' }),
        }).format(new Date(ms));
      } catch {
        return new Date(ms).toLocaleDateString();
      }
    }
    function formatDateTime(ms, localeId, timeZone) {
      if (!Number.isFinite(ms)) return '—';
      try {
        return new Intl.DateTimeFormat(tagOf(localeId), {
          timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
        }).format(new Date(ms));
      } catch {
        return new Date(ms).toLocaleString();
      }
    }
    function dayKey(ms, timeZone) {
      try {
        const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms));
        const pick = (type) => parts.find((part) => part.type === type)?.value ?? '';
        return `${pick('year')}-${pick('month')}-${pick('day')}`;
      } catch {
        const d = new Date(ms);
        return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
      }
    }

    function phaseInfo(s, t) {
      if (s.paused) {
        return {
          attr: 'paused',
          label: t('status.paused'),
          desc: s.underlyingPhase === 'sleeping' ? t('status.paused.sleeping') : t('status.paused.awake'),
        };
      }
      if (s.phase === 'sleeping') {
        const desc = s.sleepKind === 'fixed'
          ? t('status.sleep.fixed')
          : s.wakeCause === 'alarm' ? t('status.sleep.alarm') : t('status.sleep.natural');
        return { attr: 'sleeping', label: t('status.sleeping'), desc };
      }
      const desc = s.awakeReason === 'chat'
        ? t('status.awake.chat')
        : s.activeCycle ? t('status.awake.cycle') : t('status.awake.ready');
      return { attr: 'awake', label: t('status.awake'), desc };
    }

    function wakeSourceKey(s) {
      switch (s.wakeCause) {
        case 'alarm': return 'now.source.alarm';
        case 'fixed': return 'now.source.fixed';
        case 'manual': return 'now.source.manual';
        case 'message': return 'now.source.message';
        default: return 'now.source.natural';
      }
    }

    function phoneCopy(phone, t) {
      const state = ['connected', 'disabled', 'no-chat', 'ambiguous', 'not-found'].includes(phone.state) ? phone.state : 'no-chat';
      return {
        label: t(`phone.state.${state}`),
        desc: t(`phone.desc.${state}`, { count: phone.count ?? 0 }),
      };
    }

    function settingsDraftOf(settings) {
      return {
        personaPrompt: typeof settings?.personaPrompt === 'string' ? settings.personaPrompt : '',
        energy: Number.isInteger(settings?.energy) ? settings.energy : 30,
        activities: { ...(settings?.activities ?? {}) },
      };
    }

    function energyPreview(base, energy) {
      const e = Number.isInteger(energy) && energy >= 0 && energy <= 100 ? energy : 30;
      const idleBase = Number(base?.idleSleepDelayMs) || 0;
      const activityBase = Number(base?.maxActivityMs) || 0;
      const wakesBase = Number(base?.maxWakesPerHour) || 0;
      const napMinBase = Number(base?.daytimeNapMinMs) || 0;
      const napMaxBase = Number(base?.daytimeNapMaxMs) || 0;
      const idleMs = e === 0 ? 0 : Math.max(1000, Math.round(idleBase * (e / 30)));
      const activityMs = e === 0 ? 0 : Math.max(60_000, Math.round(activityBase * (e / 30)));
      const wakes = e === 0 ? 0 : Math.max(1, Math.round(wakesBase * (e / 30)));
      const factor = e === 0 ? 3 : e < 30 ? Math.min(3, 30 / Math.max(e, 1)) : Math.max(0.3, 30 / e);
      const napMin = Math.max(60_000, Math.round(napMinBase * factor));
      const napMax = Math.max(napMin, Math.round(napMaxBase * factor));
      return {
        energy: e,
        chatIdleSeconds: Math.round(idleMs / 1000),
        maxActivityMinutes: Math.round(activityMs / 60_000),
        maxWakesPerHour: wakes,
        napMinMinutes: Math.round(napMin / 60_000),
        napMaxMinutes: Math.round(napMax / 60_000),
      };
    }

    function settingsErrorText(code, t) {
      if (code === 'invalid-energy') return t('settings.error.invalid-energy');
      if (code === 'invalid-persona' || code === 'settings-too-large') return t('settings.error.invalid-persona');
      return t('settings.error.generic');
    }

    function MiniCard({ icon, title, big, sub }) {
      return h('section', { className: 'fish-ui-card fish-ui-mini' },
        h('div', { className: 'fish-ui-mini-head' }, h(icon, { size: 15 }), h('span', null, title)),
        h('div', { className: 'fish-ui-big' }, big),
        sub ? h('p', { className: 'fish-ui-muted' }, sub) : null);
    }

    function StatusView({ data, now, t, localeId }) {
      const s = data.state;
      const tz = s.timezone;
      const dash = t('common.dash');
      const info = phaseInfo(s, t);
      const sleeping = !s.paused && s.phase === 'sleeping';
      const awake = !s.paused && s.phase === 'awake';
      const min = s.napMinutes.min;
      const max = s.napMinutes.max;
      const energy = Number.isInteger(s.energy) ? s.energy : 30;

      const chips = [
        h('span', { className: 'fish-ui-chip', key: 'energy' }, t('now.energyBadge', { energy })),
        h('span', { className: 'fish-ui-chip', key: 'fixed' }, t('now.fixedBadge', { start: s.fixedSleep.start, end: s.fixedSleep.end })),
      ];
      if (sleeping && Number.isFinite(s.wakeAt)) {
        chips.push(h('span', { className: 'fish-ui-chip', key: 'sleep' }, t('now.untilWake', { time: duration(s.wakeAt - now, t) })));
      }
      if (awake && Number.isFinite(s.awakeSince) && now >= s.awakeSince) {
        chips.push(h('span', { className: 'fish-ui-chip', key: 'awake' }, t('now.awakeFor', { time: duration(now - s.awakeSince, t) })));
      }
      if (awake && !s.activeCycle && Number.isFinite(s.dozeAt) && s.dozeAt > now) {
        chips.push(h('span', { className: 'fish-ui-chip', key: 'doze' }, t('now.dozeIn', { time: duration(s.dozeAt - now, t) })));
      }
      if (s.activeCycle?.title) chips.push(h('span', { className: 'fish-ui-chip', key: 'cycle' }, s.activeCycle.title));

      let nextBig = dash;
      let nextSub = '';
      if (s.paused) {
        nextBig = t('common.paused');
        nextSub = s.underlyingPhase === 'sleeping' ? t('status.paused.sleeping') : t('status.paused.awake');
      } else if (sleeping && energy <= 0) {
        nextBig = t('now.energyRest');
        nextSub = t('now.energyRestSub');
      } else if (sleeping && Number.isFinite(s.wakeAt)) {
        nextBig = formatClock(s.wakeAt, localeId, tz);
        nextSub = `${formatDateTime(s.wakeAt, localeId, tz)} · ${t(wakeSourceKey(s))}`;
      } else if (awake && Number.isFinite(s.alarmAt)) {
        nextBig = formatClock(s.alarmAt, localeId, tz);
        nextSub = t('now.alarmAfterSleepSub', {
          date: formatDateTime(s.alarmAt, localeId, tz),
          reason: t('now.alarm.pendingAfterSleep'),
        });
      } else if (awake) {
        nextBig = t('now.awakeNow');
        nextSub = t('now.awakeNowSub', { min, max });
      }

      let alarmBig = dash;
      let alarmSub = '';
      if (s.paused) {
        alarmBig = t('common.paused');
        alarmSub = s.underlyingPhase === 'sleeping' ? t('status.paused.sleeping') : t('status.paused.awake');
      } else if (sleeping) {
        if (s.wakeCause === 'alarm' && Number.isFinite(s.wakeAt)) {
          alarmBig = formatClock(s.wakeAt, localeId, tz);
          alarmSub = `${s.alarmReason || t('now.alarm.scheduledAt')} · ${formatDateTime(s.wakeAt, localeId, tz)}`;
        } else if (s.wakeCause === 'fixed' || s.isFixedSleepNow) {
          alarmBig = t('now.source.fixed');
          alarmSub = t('now.alarm.fixedDesc', { end: s.fixedSleep.end });
        } else {
          alarmBig = t('now.source.natural');
          alarmSub = t('now.alarm.naturalDesc', { min, max });
        }
      } else if (Number.isFinite(s.alarmAt)) {
        alarmBig = formatClock(s.alarmAt, localeId, tz);
        alarmSub = `${formatDateTime(s.alarmAt, localeId, tz)} · ${s.alarmReason || t('now.alarm.scheduledAt')} · ${t('now.alarm.pendingAfterSleep')}`;
      } else {
        alarmBig = t('now.alarm.noneTitle');
        alarmSub = t('now.alarm.noneSub', { min, max });
      }

      const phone = phoneCopy(data.phone, t);
      let proactiveValue = t('now.proactive.value', { count: s.proactiveCount, max: s.proactiveMaxPerDay });
      if (s.proactiveCount >= s.proactiveMaxPerDay) proactiveValue += ` · ${t('now.proactive.limit')}`;
      else if (Number.isFinite(s.proactiveNextAt) && s.proactiveNextAt > now + 1000) {
        proactiveValue += ` · ${t('now.proactive.availableAt', { time: formatClock(s.proactiveNextAt, localeId, tz) })}`;
      } else proactiveValue += ` · ${t('now.proactive.availableNow')}`;

      const rows = [
        ['detail.energy', t('detail.energyValue', { energy })],
        ['detail.fixedSleep', `${s.fixedSleep.start}–${s.fixedSleep.end} · ${s.timezone}`],
        ['detail.nap', t('detail.napValue', { min, max })],
        ['detail.idle', s.idleSleepDelayMinutes <= 0 ? t('detail.idleImmediate') : t('detail.idleValue', { minutes: s.idleSleepDelayMinutes })],
        ['detail.maxActivity', s.maxActivityMinutes <= 0 ? t('detail.noActivity') : t('detail.maxActivityValue', { minutes: s.maxActivityMinutes })],
        ['detail.lastWake', formatDateTime(s.lastWakeAt, localeId, tz)],
        ['detail.lastSleep', formatDateTime(s.lastSleepAt, localeId, tz)],
        ['detail.lastActivity', formatDateTime(s.lastActivityAt, localeId, tz)],
        ['detail.lastChat', formatDateTime(s.lastChatActivityAt, localeId, tz)],
        ['detail.lastProactive', s.lastProactiveAt == null ? t('now.proactive.none') : formatDateTime(s.lastProactiveAt, localeId, tz)],
        ['detail.proactive', proactiveValue],
        ['detail.notebook', data.notebook.path],
      ];
      if (s.activeCycle?.title) rows.push(['detail.activeSession', s.activeCycle.title]);
      if (s.lastError) rows.push(['detail.lastError', s.lastError, true]);

      return h('div', { className: 'fish-ui-panel' },
        h('div', { className: 'fish-ui-grid' },
          h('section', { className: 'fish-ui-card fish-ui-now' },
            h('div', { className: 'fish-ui-now-top' },
              h('p', { className: 'fish-ui-eyebrow' }, t('now.eyebrow')),
              h('span', { className: 'fish-ui-status', 'data-phase': info.attr },
                h('span', { className: 'fish-ui-status-dot' }), info.label)),
            h('h2', { className: 'fish-ui-now-title' }, info.label),
            h('p', { className: 'fish-ui-now-desc' }, info.desc),
            h('div', { className: 'fish-ui-chips' }, chips)),
          h('div', { className: 'fish-ui-side' },
            h(MiniCard, {
              icon: IconMoon,
              title: t('now.nextWake'),
              big: nextBig,
              sub: nextSub,
            }),
            h(MiniCard, {
              icon: IconBell,
              title: t('now.alarm'),
              big: alarmBig,
              sub: alarmSub,
            }),
            h(MiniCard, {
              icon: IconPhone,
              title: t('now.phone'),
              big: phone.label,
              sub: phone.desc,
            }))),
        h('section', { className: 'fish-ui-card' },
          h('div', { className: 'fish-ui-card-head' },
            h('h3', { className: 'fish-ui-section-title' }, t('detail.title')),
            h('span', { className: 'fish-ui-count' }, s.timezone)),
          h('dl', { className: 'fish-ui-details' },
            rows.map(([labelKey, value, error]) => h('div', {
              className: 'fish-ui-detail', key: labelKey, 'data-error': error ? 'true' : undefined,
            }, h('dt', null, t(labelKey)), h('dd', null, value))))));
    }

    function PhotoStrip({ paths, t }) {
      const list = Array.isArray(paths)
        ? paths.filter((item) => typeof item === 'string' && item.trim() !== '')
        : [];
      if (list.length === 0) return null;
      return h('div', { className: 'fish-ui-photo-strip', role: 'group', 'aria-label': t('photo.group') },
        list.map((photoPath, index) => {
          const src = `${PHOTO_ROUTE}?path=${encodeURIComponent(photoPath)}`;
          const name = photoPath.split('/').filter(Boolean).pop() || photoPath;
          return h('a', {
            key: `${photoPath}-${index}`, className: 'fish-ui-photo-link',
            href: src, target: '_blank', rel: 'noopener noreferrer',
            title: `${t('photo.open')} · ${photoPath}`,
            'aria-label': t('photo.alt', { name }),
          },
          h('img', {
            className: 'fish-ui-photo-thumb', src, alt: t('photo.alt', { name }), loading: 'lazy',
            onError: (event) => {
              const image = event.currentTarget;
              image.style.display = 'none';
              if (image.parentElement) image.parentElement.setAttribute('data-broken', 'true');
            },
          }),
          h('span', { className: 'fish-ui-photo-name' }, name));
        }));
    }

    function DiaryEntry({ entry, t }) {
      return h('article', { className: 'fish-ui-diary-entry' },
        h('div', { className: 'fish-ui-diary-head' },
          h('h4', { className: 'fish-ui-diary-title' }, entry.title),
          h('time', { className: 'fish-ui-diary-time' }, entry.timeText)),
        entry.summary ? h('p', { className: 'fish-ui-diary-text' }, entry.summary) : null,
        h(PhotoStrip, { paths: entry.photos, t }));
    }

    function EmptyBlock({ title, hint }) {
      return h('div', { className: 'fish-ui-empty' },
        h('div', { className: 'fish-ui-empty-title' }, title),
        hint ? h('p', null, hint) : null);
    }

    function NotebookView({ data, t, localeId }) {
      const nb = data.notebook;
      const tz = data.state.timezone;
      const diary = [...nb.diary].reverse();
      const archive = [...nb.archiveDiary].reverse();
      const updated = nb.updatedAt ? formatDateTime(nb.updatedAt, localeId, tz) : null;
      const pathMeta = [t('notebook.chars', { count: nb.length })];
      if (updated) pathMeta.push(t('notebook.updated', { time: updated }));

      return h('div', { className: 'fish-ui-panel' },
        h('div', { className: 'fish-ui-section-head' },
          h('p', { className: 'fish-ui-eyebrow' }, t('notebook.eyebrow')),
          h('h2', null, t('notebook.title')),
          h('p', null, t('notebook.subtitle'))),
        h('div', { className: 'fish-ui-pathbar' },
          h('span', null, t('notebook.path')),
          h('code', null, nb.path),
          h('span', null, pathMeta.join(' · '))),
        h('section', { className: 'fish-ui-card' },
          h('div', { className: 'fish-ui-card-head' },
            h('h3', { className: 'fish-ui-section-title' }, t('notebook.longTerm')),
            h('span', { className: 'fish-ui-count' }, `${nb.longTerm.length}`)),
          nb.longTerm.length > 0
            ? h('ul', { className: 'fish-ui-longterm' }, nb.longTerm.map((line, index) => h('li', { key: index }, line)))
            : h('p', { className: 'fish-ui-muted' }, t('notebook.longTermEmpty'))),
        h('section', { className: 'fish-ui-card' },
          h('div', { className: 'fish-ui-card-head' },
            h('h3', { className: 'fish-ui-section-title' }, t('notebook.diary')),
            h('span', { className: 'fish-ui-count' }, t('notebook.newestFirst'))),
          diary.length > 0
            ? h('div', { className: 'fish-ui-diary-list' },
              diary.map((entry, index) => h('div', { key: `${entry.at}-${index}` }, h(DiaryEntry, { entry, t }))))
            : h(EmptyBlock, { title: t('notebook.diaryEmptyTitle'), hint: t('notebook.diaryEmptyHint') })),
        archive.length > 0
          ? h('details', { className: 'fish-ui-details-toggle' },
            h('summary', null, `${t('notebook.archive')} · ${t('notebook.archiveCount', { count: archive.length })}`),
            h('div', { className: 'fish-ui-archive-body' },
              h('div', { className: 'fish-ui-diary-list' },
                archive.map((entry, index) => h('div', { key: `${entry.at}-archive-${index}` }, h(DiaryEntry, { entry, t }))))))
          : null,
        h('details', { className: 'fish-ui-details-toggle' },
          h('summary', null, t('notebook.raw')),
          h('pre', { className: 'fish-ui-raw' }, nb.text || t('notebook.emptyTitle'))));
    }

    function HistoryView({ data, t, localeId }) {
      const timeline = data.history.timeline;
      const tz = data.state.timezone;
      if (!Array.isArray(timeline) || timeline.length === 0) {
        return h('div', { className: 'fish-ui-panel' },
          h('div', { className: 'fish-ui-section-head' },
            h('p', { className: 'fish-ui-eyebrow' }, t('history.eyebrow')),
            h('h2', null, t('history.title')),
            h('p', null, t('history.subtitle'))),
          h('section', { className: 'fish-ui-card' },
            h(EmptyBlock, { title: t('history.emptyTitle'), hint: t('history.emptyHint') })));
      }
      const groups = [];
      let current = null;
      for (const item of timeline) {
        const key = dayKey(item.at, tz);
        if (current === null || current.key !== key) {
          current = { key, at: item.at, items: [] };
          groups.push(current);
        }
        current.items.push(item);
      }
      return h('div', { className: 'fish-ui-panel' },
        h('div', { className: 'fish-ui-section-head' },
          h('p', { className: 'fish-ui-eyebrow' }, t('history.eyebrow')),
          h('h2', null, t('history.title')),
          h('p', null, t('history.subtitle'))),
        h('section', { className: 'fish-ui-card fish-ui-history' },
          groups.map((group) => h(React.Fragment, { key: group.key },
            h('h3', { className: 'fish-ui-day' }, formatDate(group.at, localeId, tz, true)),
            group.items.map((item, index) => {
              const kindKey = `kind.${item.kind}`;
              const kindLabel = t(kindKey) === kindKey ? item.kind : t(kindKey);
              const photoPaths = Array.isArray(item.photos) && item.photos.length > 0
                ? item.photos
                : item.kind === 'photo' && typeof item.detail === 'string' ? [item.detail] : [];
              return h('div', {
                className: 'fish-ui-event', 'data-kind': item.kind, key: `${group.key}-${index}`,
              },
              h('div', { className: 'fish-ui-event-head' },
                h('span', { className: 'fish-ui-event-kind' }, kindLabel),
                h('time', { className: 'fish-ui-event-time' }, formatClock(item.at, localeId, tz))),
              h('h4', { className: 'fish-ui-event-title' }, item.title),
              item.detail ? h('p', { className: 'fish-ui-event-detail' }, item.detail) : null,
              h(PhotoStrip, { paths: photoPaths, t }));
      })))));
    }

    function SettingsView({ t, localeId, timezone, onSaved }) {
      const [payload, setPayload] = React.useState(null);
      const [baseline, setBaseline] = React.useState(null);
      const [draft, setDraft] = React.useState(null);
      const [loading, setLoading] = React.useState(true);
      const [loadError, setLoadError] = React.useState(null);
      const [saving, setSaving] = React.useState(false);
      const [saveProblem, setSaveProblem] = React.useState(null);
      const [savedFlash, setSavedFlash] = React.useState(false);
      const sequence = React.useRef(0);

      const loadSettings = React.useCallback(async () => {
        const seq = ++sequence.current;
        setLoading(true);
        setLoadError(null);
        try {
          const response = await fetch(SETTINGS_ROUTE, { headers: { Accept: 'application/json' } });
          let next = null;
          try { next = await response.json(); } catch { /* handled below */ }
          if (!response.ok || !next || next.ok !== true) throw new Error(next?.error || `HTTP ${response.status}`);
          if (seq !== sequence.current) return;
          const nextDraft = settingsDraftOf(next.settings);
          setPayload(next);
          setBaseline(nextDraft);
          setDraft(nextDraft);
          setSavedFlash(false);
          setSaveProblem(null);
        } catch (cause) {
          if (seq !== sequence.current) return;
          setLoadError(cause instanceof Error ? cause.message : String(cause));
        } finally {
          if (seq === sequence.current) setLoading(false);
        }
      }, []);

      React.useEffect(() => {
        void loadSettings();
        return () => { sequence.current += 1; };
      }, [loadSettings]);

      const header = h('div', { className: 'fish-ui-section-head' },
        h('p', { className: 'fish-ui-eyebrow' }, t('settings.eyebrow')),
        h('h2', null, t('settings.title')),
        h('p', null, t('settings.subtitle')));

      if (loading) {
        return h('div', { className: 'fish-ui-panel' }, header,
          h('div', { className: 'fish-ui-state', role: 'status', 'aria-live': 'polite' },
            h('div', { className: 'fish-ui-spinner', 'aria-hidden': 'true' }),
            h('p', null, t('settings.loading'))));
      }
      if (loadError !== null || payload === null || draft === null || baseline === null) {
        return h('div', { className: 'fish-ui-panel' }, header,
          h('div', { className: 'fish-ui-state', role: 'alert' },
            h('div', { className: 'fish-ui-state-title' }, t('settings.loadErrorTitle')),
            h('p', null, t('settings.loadErrorHint')),
            h('p', null, t('settings.loadErrorGeneric')),
            h('button', { type: 'button', className: 'fish-ui-button', onClick: () => { void loadSettings(); } }, t('settings.retry'))));
      }

      const limits = payload.limits;
      const personaMax = limits?.personaMaxChars ?? 10000;
      const energyMin = limits?.energy?.min ?? 0;
      const energyMax = limits?.energy?.max ?? 100;
      const energyStep = limits?.energy?.step ?? 1;
      const trimmedPersona = draft.personaPrompt.trim();
      const personaCount = draft.personaPrompt.length;
      const personaOver = trimmedPersona.length > personaMax;
      const energyValid = Number.isInteger(draft.energy) && draft.energy >= energyMin && draft.energy <= energyMax;
      const validation = !energyValid
        ? t('settings.error.invalid-energy')
        : personaOver ? t('settings.error.invalid-persona') : null;
      const sameActivities = SETTINGS_ACTIVITY_IDS.every((id) => (draft.activities[id] !== false) === (baseline.activities[id] !== false));
      const dirty = trimmedPersona !== baseline.personaPrompt || draft.energy !== baseline.energy || !sameActivities;
      const effects = energyPreview(payload.energyBase, draft.energy);
      const savedAtText = Number.isFinite(payload.settings.updatedAt) && payload.settings.updatedAt > 0
        ? t('settings.savedAt', { time: formatDateTime(payload.settings.updatedAt, localeId, timezone || 'UTC') })
        : t('settings.neverSaved');

      const updateDraft = (patch) => {
        setDraft((previous) => ({ ...previous, ...patch }));
        setSavedFlash(false);
        setSaveProblem(null);
      };
      const toggleActivity = (id) => {
        setDraft((previous) => ({
          ...previous,
          activities: { ...previous.activities, [id]: previous.activities[id] === false },
        }));
        setSavedFlash(false);
        setSaveProblem(null);
      };
      const restoreDefaults = () => {
        setDraft(settingsDraftOf(payload.defaults));
        setSavedFlash(false);
        setSaveProblem(null);
      };
      const save = async () => {
        if (saving || validation !== null || !dirty) return;
        setSaving(true);
        setSaveProblem(null);
        setSavedFlash(false);
        try {
          const response = await fetch(SETTINGS_ROUTE, {
            method: 'POST',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify({
              personaPrompt: trimmedPersona,
              energy: draft.energy,
              activities: { ...draft.activities },
            }),
          });
          let next = null;
          try { next = await response.json(); } catch { /* handled below */ }
          if (!response.ok || !next || next.ok !== true) {
            const error = new Error(next?.error || `HTTP ${response.status}`);
            error.code = next?.code;
            throw error;
          }
          const nextDraft = settingsDraftOf(next.settings);
          setPayload(next);
          setBaseline(nextDraft);
          setDraft(nextDraft);
          setSavedFlash(true);
          setSaveProblem(null);
          if (typeof onSaved === 'function') onSaved();
        } catch (cause) {
          setSaveProblem(settingsErrorText(cause?.code, t));
        } finally {
          setSaving(false);
        }
      };

      const activityRows = SETTINGS_ACTIVITY_IDS.map((id) => {
        const on = draft.activities[id] !== false;
        const label = t(`settings.activity.${id}.label`);
        return h('div', { className: 'fish-ui-switch-row', key: id },
          h('div', { className: 'fish-ui-switch-copy' },
            h('div', { className: 'fish-ui-switch-title' }, label),
            h('p', { className: 'fish-ui-switch-desc' }, t(`settings.activity.${id}.desc`))),
          h('button', {
            type: 'button', role: 'switch', className: 'fish-ui-switch',
            'aria-checked': on ? 'true' : 'false', 'aria-label': label,
            disabled: saving, onClick: () => toggleActivity(id),
          }, h('span', { className: 'fish-ui-switch-thumb', 'aria-hidden': 'true' })));
      });

      const effectItems = effects.energy === 0
        ? h('p', { className: 'fish-ui-settings-note' }, t('settings.energy.zeroNote'))
        : h('ul', { className: 'fish-ui-effect-list' },
          h('li', null, t('settings.energy.effectActivity', { minutes: effects.maxActivityMinutes })),
          h('li', null, t('settings.energy.effectIdle', { time: duration(effects.chatIdleSeconds * 1000, t) })),
          h('li', null, t('settings.energy.effectNap', { min: effects.napMinMinutes, max: effects.napMaxMinutes })),
          h('li', null, t('settings.energy.effectWakes', { count: effects.maxWakesPerHour })));

      const statusText = saveProblem !== null
        ? saveProblem
        : validation !== null
          ? validation
          : savedFlash && !dirty
            ? t('settings.saved')
            : dirty ? t('settings.unsaved') : savedAtText;

      return h('div', { className: 'fish-ui-panel' }, header,
        h('div', { className: 'fish-ui-settings' },
          h('section', { className: 'fish-ui-card' },
            h('div', { className: 'fish-ui-card-head' },
              h('h3', { className: 'fish-ui-section-title' }, t('settings.persona.title'))),
            h('p', { className: 'fish-ui-muted', style: { marginTop: 0 } }, t('settings.persona.hint')),
            h('textarea', {
              id: 'fish-settings-persona', className: 'fish-ui-textarea', rows: 7,
              value: draft.personaPrompt, placeholder: t('settings.persona.placeholder'),
              disabled: saving, 'aria-label': t('settings.persona.title'),
              'aria-describedby': 'fish-settings-persona-meta',
              onChange: (event) => updateDraft({ personaPrompt: event.target.value }),
            }),
            h('div', {
              id: 'fish-settings-persona-meta', className: 'fish-ui-field-meta',
              'data-over': personaOver ? 'true' : undefined,
            },
            h('span', null, t('settings.persona.count', { count: personaCount, max: personaMax })),
            personaOver ? h('span', null, t('settings.error.invalid-persona')) : null)),
          h('section', { className: 'fish-ui-card' },
            h('div', { className: 'fish-ui-card-head' },
              h('h3', { className: 'fish-ui-section-title' }, t('settings.energy.title')),
              h('span', { className: 'fish-ui-energy-value' }, t('settings.energy.value', { value: draft.energy }))),
            h('p', { className: 'fish-ui-muted', style: { marginTop: 0 } }, t('settings.energy.description')),
            h('input', {
              id: 'fish-settings-energy', type: 'range', className: 'fish-ui-range',
              min: energyMin, max: energyMax, step: energyStep, value: draft.energy,
              disabled: saving, 'aria-label': t('settings.energy.title'),
              'aria-valuetext': t('settings.energy.value', { value: draft.energy }),
              onChange: (event) => updateDraft({ energy: Number(event.target.value) }),
            }),
            h('div', { className: 'fish-ui-range-labels', 'aria-hidden': 'true' },
              h('span', null, t('settings.energy.min')),
              h('span', null, t('settings.energy.mid')),
              h('span', null, t('settings.energy.max'))),
            h('p', { className: 'fish-ui-settings-note' }, t('settings.energy.previewTitle')),
            effectItems),
          h('section', { className: 'fish-ui-card' },
            h('div', { className: 'fish-ui-card-head' },
              h('h3', { className: 'fish-ui-section-title' }, t('settings.activities.title'))),
            h('p', { className: 'fish-ui-muted', style: { marginTop: 0 } }, t('settings.activities.hint')),
            h('div', { className: 'fish-ui-switch-list', role: 'group', 'aria-label': t('settings.activities.title') }, activityRows),
            h('p', { className: 'fish-ui-settings-note' }, t('settings.restNote')))),
        h('div', { className: 'fish-ui-settings-actions' },
          h('button', {
            type: 'button', className: 'fish-ui-button fish-ui-button-primary',
            disabled: saving || !dirty || validation !== null, onClick: () => { void save(); },
          }, saving ? t('settings.saving') : t('settings.save')),
          h('button', {
            type: 'button', className: 'fish-ui-button',
            disabled: saving || !dirty, onClick: restoreDefaults,
          }, t('settings.reset')),
          h('div', {
            className: 'fish-ui-settings-status', role: 'status', 'aria-live': 'polite',
            'data-error': saveProblem !== null || validation !== null ? 'true' : undefined,
            'data-saved': savedFlash && dirty === false && validation === null && saveProblem === null ? 'true' : undefined,
          }, statusText)));
    }

    function FishLifePage(props) {
      const { t, subscribeLocale, getLocaleSnapshot } = props;
      const localeSnapshot = React.useSyncExternalStore(subscribeLocale, getLocaleSnapshot, getLocaleSnapshot);
      const localeId = localeSnapshot.active;
      const [data, setData] = React.useState(null);
      const [receivedAt, setReceivedAt] = React.useState(0);
      const [loading, setLoading] = React.useState(true);
      const [refreshing, setRefreshing] = React.useState(false);
      const [error, setError] = React.useState(null);
      const [tab, setTab] = React.useState('status');
      const [nowTick, setNowTick] = React.useState(Date.now());
      const requestSeq = React.useRef(0);
      const tabBase = 'fish-life-tabs';

      const load = React.useCallback(async () => {
        const seq = ++requestSeq.current;
        setRefreshing(true);
        try {
          const response = await fetch(ROUTE, {
            headers: { Accept: 'application/json' },
          });
          let payload = null;
          try { payload = await response.json(); } catch { /* handled below */ }
          if (!response.ok || !payload || payload.ok !== true) {
            throw new Error(payload?.error || `HTTP ${response.status}`);
          }
          if (seq !== requestSeq.current) return;
          setData(payload);
          setReceivedAt(Date.now());
          setNowTick(Date.now());
          setError(null);
        } catch (cause) {
          if (seq !== requestSeq.current) return;
          setError(cause instanceof Error ? cause.message : String(cause));
        } finally {
          if (seq === requestSeq.current) {
            setLoading(false);
            setRefreshing(false);
          }
        }
      }, []);

      React.useEffect(() => {
        void load();
        const timer = setInterval(() => {
          if (typeof document === 'undefined' || document.visibilityState !== 'hidden') void load();
        }, POLL_MS);
        const onVisibility = () => {
          if (typeof document !== 'undefined' && document.visibilityState === 'visible') void load();
        };
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
        return () => {
          requestSeq.current += 1;
          clearInterval(timer);
          if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
        };
      }, [load]);

      React.useEffect(() => {
        const timer = setInterval(() => setNowTick(Date.now()), 1000);
        return () => clearInterval(timer);
      }, []);

      const now = data ? data.generatedAt + Math.max(0, nowTick - receivedAt) : nowTick;
      const tabs = [
        ['status', t('tab.status')],
        ['notebook', t('tab.notebook')],
        ['history', t('tab.history')],
        ['settings', t('tab.settings')],
      ];
      const info = data ? phaseInfo(data.state, t) : null;
      const timezone = data?.state.timezone || 'UTC';

      const onTabKeyDown = (event, index) => {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
        event.preventDefault();
        const delta = event.key === 'ArrowRight' ? 1 : -1;
        const next = tabs[(index + delta + tabs.length) % tabs.length][0];
        setTab(next);
        if (typeof document !== 'undefined') {
          setTimeout(() => document.getElementById(`${tabBase}-tab-${next}`)?.focus(), 0);
        }
      };

      let content;
      if (data === null) {
        if (loading) {
          content = h('div', { className: 'fish-ui-state', role: 'status', 'aria-live': 'polite' },
            h('div', { className: 'fish-ui-spinner', 'aria-hidden': 'true' }),
            h('p', null, t('loading')));
        } else {
          content = h('div', { className: 'fish-ui-state', role: 'alert' },
            h('div', { className: 'fish-ui-state-title' }, t('loadErrorTitle')),
            h('p', null, t('loadErrorHint')),
            error ? h('p', null, error) : null,
            h('button', { type: 'button', className: 'fish-ui-button', onClick: () => { void load(); } }, t('retry')));
        }
      } else if (tab === 'notebook') {
        content = h(NotebookView, { data, t, localeId });
      } else if (tab === 'history') {
        content = h(HistoryView, { data, t, localeId });
      } else if (tab === 'settings') {
        content = h(SettingsView, { t, localeId, timezone, onSaved: () => { void load(); } });
      } else {
        content = h(StatusView, { data, now, t, localeId });
      }

      return h('div', { className: 'fish-ui-page' },
        h('div', { className: 'fish-ui-inner' },
          h('header', { className: 'fish-ui-header' },
            h('div', { className: 'fish-ui-brand' },
              h('div', { className: 'fish-ui-logo', 'aria-hidden': 'true' }, h(FishLogo, { size: 40 })),
              h('div', { style: { minWidth: 0 } },
                h('h1', { className: 'fish-ui-title' }, t('title')),
                h('p', { className: 'fish-ui-subtitle' }, t('subtitle')))),
            h('div', { className: 'fish-ui-header-tools' },
              info ? h('span', { className: 'fish-ui-status', 'data-phase': info.attr },
                h('span', { className: 'fish-ui-status-dot' }), info.label) : null,
              h('button', {
                type: 'button', className: 'fish-ui-refresh', 'aria-label': t('refreshAria'),
                disabled: refreshing, onClick: () => { void load(); },
              },
              h('span', { className: refreshing ? 'fish-ui-spin' : undefined, style: { display: 'inline-flex' } }, h(IconRefresh, { size: 15 })),
              h('span', null, refreshing ? t('refreshing') : t('refresh'))))),
          data ? h('div', { className: 'fish-ui-tabs-row' },
            h('div', { className: 'fish-ui-tabs', role: 'tablist', 'aria-label': t('tabs.label') },
              tabs.map(([key, label], index) => h('button', {
                type: 'button',
                role: 'tab',
                id: `${tabBase}-tab-${key}`,
                key,
                className: 'fish-ui-tab',
                'aria-selected': tab === key ? 'true' : 'false',
                'aria-controls': `${tabBase}-panel`,
                tabIndex: tab === key ? 0 : -1,
                onClick: () => setTab(key),
                onKeyDown: (event) => onTabKeyDown(event, index),
              }, label)))) : null,
          data && error ? h('div', { className: 'fish-ui-stale', role: 'status' }, t('staleWarning', { message: error })) : null,
          data
            ? h('div', { id: `${tabBase}-panel`, role: 'tabpanel', 'aria-labelledby': `${tabBase}-tab-${tab}`, className: 'fish-ui-panel' }, content)
            : content,
          data ? h('footer', { className: 'fish-ui-footer' },
            h('span', null, t('footer.auto')),
            h('span', { className: 'fish-ui-footer-dot', 'aria-hidden': 'true' }),
            h('span', null, t('footer.source')),
            h('span', { className: 'fish-ui-footer-dot', 'aria-hidden': 'true' }),
            h('span', null, t('footer.updated', { time: formatClock(data.generatedAt, localeId, timezone, true) }))) : null));
    }

    const inject = ['slots', 'locale'];

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), 'super-sleepy-fish: client dictionaries');
      ctx.effect(() => {
        const style = document.createElement('style');
        style.dataset.plugin = 'dsh-super-sleepy-fish';
        style.textContent = CSS;
        document.head.appendChild(style);
        return () => { style.remove(); };
      }, 'super-sleepy-fish: styles');

      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 30,
        label: () => ctx.locale.bind(NS)('panel.label'),
      }, FishGlyph));

      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: PANEL_ID,
        inject: () => ({
          t: ctx.locale.bind(NS),
          subscribeLocale: (listener) => ctx.locale.subscribe(listener),
          getLocaleSnapshot: () => ctx.locale.getSnapshot(),
        }),
      }, FishLifePage));
    }

    const module = { exports: {} };
    module.exports.inject = inject;
    module.exports.apply = apply;
    return module.exports;
  },
});
