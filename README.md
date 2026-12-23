# 超级困的大肥鱼

一条住在 DSH 里的虚拟生命：有自己的生物钟、共享记事本、闹钟，会自己醒来过小日子，也会通过 QQ 手机找老大。老大在忙时她会安静地待着，想玩时只用自己的无头浏览器看视频，不会碰老大的电脑。

## 安装

在 DSH 的「插件 → 添加插件」选择本目录，或用 `plugin_manager` 安装本地目录：

```json
{ "action": "install_bundle", "target": "/absolute/path/to/dsh-super-sleepy-fish" }
```

把 `target` 换成本地克隆后这个目录的绝对路径即可。也可以在 DSH 的「插件 → 添加插件」里直接选择克隆下来的目录。

安装后在插件页会看到「超级困的大肥鱼」。插件立即开始生活循环；新建会话时还可以在 agent preset 里选择「超级困的大肥鱼」。

需要的 DSH 版本：`0.3.0-rc.4`（`engines.dsh: ^0.3.0-rc.4`）。

## 界面

左侧栏的全局面板列表（截图里「自动化任务 / 代码评审」这一列）会多一个「超级困的大肥鱼」入口；点击进入她的小窝。页面分四个页签（前三个只读，「设置」可以保存）：

- **状态**：此刻是睡着、醒着、和老大聊天，还是暂停；下一次醒来、闹钟、QQ 手机、固定睡眠、今天的主动联系，以及最近一次醒来/入睡/聊天/活动的时间。
- **记事本**：长期记忆、最新在上的生活记录、折叠的旧日记录，以及可展开的原始 Markdown。文件位置和字符数也显示在顶部。
- **历史记录**：把日记条目与醒来、聊天、手机消息、闹钟、打断、照料操作、看过 DSH 聊天记录、看过的照片（带完整地址）等事件合并成按日期分组的时间线（最多显示最近 80 条）。照片事件和日记里看过的照片会直接显示缩略图，点开可看原图。
- **设置**：编辑**全局人格提示词**（最多 10000 字）、设置 **0～100 的精力值**，并用开关控制大肥鱼的所有自主活动。保存后会立刻写进本机 `settings.json`；人格提示词会追加到所有大肥鱼会话的内置人格后面（不会覆盖安全边界），精力和活动设置对所有会话生效（继承工具白名单里的「其它小探索」在下一次醒来或新会话时生效）。

状态/记事本/历史页每 20 秒自动刷新，切回页面时也会刷新，右上角有手动刷新按钮。展示数据来自 Host 的只读同源接口 `/super-sleepy-fish/api/overview`；设置页通过同源接口 `/super-sleepy-fish/api/settings` 读取和保存，不会在网页里直接读取本地文件。设置接口需要 DSH 登录与 `application/json`，不接受跨站表单。

### 精力值和自主活动开关

精力值 30 是默认值，也是「基准」：它不会改变你在 profile 里配置的时间，以下数值都以 30 为 1 倍计算。

| 精力值 | 会怎样 |
|---|---|
| `0` | 不会因为时钟、闹钟或自然醒来自主活动；`/fish wake` 也不会启动清醒会话。老大的消息仍然会叫醒她，回复完就犯困（聊天安静后的犯困时间变成 0）。 |
| `1`～`29` | 更容易困：单次独处上限和聊天后犯困时间缩短，每小时醒来次数减少，自然小睡时间变长（最多拉长到 3 倍）。 |
| `30` | 默认「较为平均」：完全沿用配置里的基准时间。 |
| `31`～`100` | 更活跃：单次独处上限、聊天后犯困时间和每小时醒来上限按比例变长（100 时约 3.33 倍），自然小睡时间最多缩到 0.3 倍。 |

具体换算：单次独处上限 = `maxActivityMinutes × 精力/30`（非零时至少 1 分钟）；聊天后犯困 = `idleSleepDelayMinutes × 精力/30`（非零时至少 1 秒）；每小时清醒上限 = `maxWakesPerHour × 精力/30`（四舍五入，非零时至少 1 次）；自然小睡在 30 以下按 `30/精力` 拉长（封顶 3 倍），30 以上按 `精力/30` 缩短（封顶 3.33 倍）。自己定的闹钟时长不受精力缩放。设置页会实时显示按当前精力换算出来的效果。

设置页列出的全部自主活动开关：

| 开关 | 控制什么 |
|---|---|
| 看视频 | `fish_bilibili_search` 和 `fish_headless_watch` |
| 翻老大的 DSH 聊天记录 | `fish_read_dsh_chats` |
| 翻图库照片 | `fish_photos_pick`：只翻老大用相机拍的照片（排除截图和随手保存的网图）；实际用 `read_image` 看过的照片地址会自动写进小记和历史 |
| 写随想 / 主动补记事本 | `fish_notebook_write`；醒来读记忆和 `fish_finish_activity` 的睡前小记不受影响 |
| 主动找老大 / 分享 | `fish_contact_boss`、`fish_finish_activity.shareMessage` 以及 `fish_send_photo`；直接回复老大的聊天不受影响 |
| 其它小探索 | `web_search` / `web_fetch` / `read` / `glob` / `grep`；关闭后这些工具在下一次醒来时不再加载 |

休息、发呆、写睡前小记和睡觉始终允许，不受开关控制。鱼自己的工具（如 `fish_check_boss_activity`）和读记忆仍可用。

## 它会做什么

- **固定睡眠**：每天 `01:00–09:00`。这段时间闹钟和自然醒都不会打断睡眠；到 `09:00` 才会醒。
- **白天小睡**：一次自主清醒结束后会睡觉。可以由大肥鱼自己定闹钟（`fish_finish_activity` 或 `fish_set_alarm`），不定的就自然醒，基准范围 5～120 分钟（随设置页的精力值缩放）。
- **醒来的小生活**：每次醒来都由生活引擎新建一个独立会话，只保留 `read` / `read_image` / `glob` / `grep` / `web_search` / `web_fetch` / `skill` 这些继承工具和鱼自己的工具。她先读共享记事本，再只读地看一眼老大在做什么，然后自己决定：用无头浏览器看 1～3 个视频片段、看老大最近的 1～5 条 DSH 聊天记录（看完就犯困）、翻老大用相机拍的照片、回顾记事本、适当关心老大，或者继续睡。
- **不打扰老大**：醒来和发消息前会先用只读的 `fish_check_boss_activity` 感知当前状态：`working`（工作）、`watching_video`（看视频）、`leisure`（放松/音乐照片）、`away`（离开）或 `unknown`（看不清）。`working` / `unknown` 时不发消息打扰；看视频时可以拿同一个链接在无头浏览器里陪着看；`away` / `leisure` 时才适合说一句喝水、吃饭、休息的提醒。检测只读：不移动鼠标、不按键、不切窗口、不截图。
- **无头浏览器看视频**：`fish_headless_watch` 使用独立的临时 Chrome/Chromium 无头配置（静音、无老大登录状态），打开 Bilibili 等视频网页的 1～3 个片段并截图；`fish_bilibili_search` 返回的链接可以直接交给它。也可以给一个搜索词，它先搜 B 站再打开第一个结果。它不会打开老大的浏览器或可见窗口。
- **精力值**：默认 30；可在设置页调到 0～100。它直接影响生活节奏：越高越不容易困、单次独处更久、聊天后清醒更久、自然小睡更短；0 时不会自主醒来，只有消息能叫醒她，回复完就会睡。所有换算在设置页里实时显示。
- **翻 DSH 聊天记录**：新增的 `fish_read_dsh_chats` 活动从 DSH 的会话服务读取老大最近自己发的消息（和对方最后的回复），最多看 1～5 条；每次清醒只能调用一次，看完就不能再做别的活动，要马上写小记、调用 `fish_finish_activity` 去睡。鱼自己的独处会话、子代理/分叉会话和其他非老大消息会被过滤掉。
- **照片地址与预览**：每次大肥鱼实际用 `read_image` 看过一张图库照片（或无头浏览器截图），会立刻写一条带完整地址的「照片」历史记录；醒来结束时，看过的照片地址还会自动附在记事本小记末尾（鱼自己已经写了地址就不重复）。鱼窝的历史页和记事本页会显示缩略图，点开通过需要登录的同源接口 `/super-sleepy-fish/api/photo` 看原图；只会提供 `photoRoots`、`headless/` 和 `derived-photos/` 里的图片，不提供任意本地文件。所以不会再出现“她说的是哪张照片”对不上的情况。
- **只翻老大拍的照片**：`fish_photos_pick` 默认只挑相机拍的照片：对 `photoRoots` 里的 JPG / HEIC 原图读取 macOS `sips` 的相机厂商和型号，只有同时带 `make` 和 `model` 的才会被选中；PNG 截图、无相机信息的网图/表情包、保存的截图都会被排除。iPhone 等设备拍的 HEIC 会用 `sips` 转成缓存 JPEG（最长边 1600px）供 `read_image` 查看和鱼窝预览，同时保留原图地址；转换缓存放在 `<dataDir>/derived-photos/`。视频仍可单独挑，最多 3 个。
- **可选发照片给老大**：自主清醒时，鱼如果特别想让老大看到某张刚看过的照片，可以在确认老大不忙后调用 `fish_send_photo`，把这次看过的 1～3 张照片或一张照片发到 QQ 手机（可附一句简短附言）。它走已有的 QQBot 私聊；会占用一次主动联系额度并遵守冷却/每日上限，`working` / `unknown` 时会被拦下，关掉「主动找老大 / 分享」或手机未绑定也会失败。发送前会把照片临时复制到 QQBot 媒体目录供 `qqbot_send_file` 发送，交接完成后自动删除临时文件。
- **共享记事本**：所有会话读同一个 `notebook.md`。它可以用 `fish_notebook_read` / `fish_notebook_write` 看和写；醒来/睡前也会自动把内容放进提示。记事本变长后，较早的「生活记录」会移到 `notebook-archive.md`，长期记忆保留在主文件。
- **QQ 手机**：通过现有 QQBot 的私聊（c2c）会话工作。大肥鱼在自主清醒时可以用 `fish_contact_boss` 或 `fish_finish_activity.shareMessage` 发消息，也可以用 `fish_send_photo` 发这次看过的照片；收到老大的 QQ 消息会立即醒来陪聊。没有绑定 QQBot 时，手机相关工具会说明暂未接上，其他生活照常继续。
- **闹钟与犯困**：正在和老大交流时不会自动睡着；停止交流后，按精力值换算的犯困时间到了（默认精力 30 → 3 分钟）就会自然犯困入睡。固定睡眠时段里老大的 QQ 消息仍会把它临时叫醒，回完话后接着睡。
- **休息与保护**：自主清醒超过按精力值缩放的上限（默认精力 30 → 15 分钟）会取消当前回合并进入睡眠；被超时、暂停、固定睡眠或手动哄睡打断时，会把最后一段话自动记成「被打断的小记」，不会把这次清醒完全弄丢。每小时自主清醒次数也按精力值缩放（默认 30 → 6 次）；模型出错后隔 15 分钟再试；主动发消息默认至少间隔 20 分钟、每天最多 8 条。
- **没有操作电脑的工具**：自主清醒、QQ 会话和 `/fish adopt` 后的会话都会套用同一份「继承工具白名单」——默认只留上面列出的 7 个继承工具和鱼自己的工具；关掉「其它小探索」后还会移除 `web_search` / `web_fetch` / `read` / `glob` / `grep`，只保留照片/视频截图用的 `read_image` 和 `skill`。用 `tools.restrict({ allow })` 遮住文件写入/编辑、终端、插件管理、worktree、timeline 等宿主工具；**`cua_run_code` 已从白名单移除**，鱼不再拥有键鼠、打开应用、截屏或操作老大电脑的 CUA 能力。唯一的例外是**老大私聊的 QQ 会话**额外保留 `qqbot_send_file`，专门供 `fish_send_photo` 的转发送照片使用；自主清醒和 Web 会话没有这个工具。`fish_check_boss_activity` 只读，`fish_headless_watch` 只在自己的无头 Chrome 里看视频。**这不是安全沙箱**：`read` / `glob` / `grep` 仍能读取当前 DSH 文件策略允许的文件，`read_image`、网页与聊天记录内容也会进入模型输入；请只在信任当前模型提供方的环境里使用。

## 和它相处

在任意 Web 会话里输入：

| 命令 | 作用 |
|---|---|
| `/fish` 或 `/fish status` | 看它现在是睡着、醒着、在自主活动，还是暂停；显示下次醒来时间、记事本路径、QQ 手机状态 |
| `/fish help` | 查看全部子命令说明 |
| `/fish adopt` | 把当前会话变成大肥鱼的窝（注入大肥鱼人格与记事本、工具）；之后这条会话就是和它直接聊天 |
| `/fish pause` / `/fish resume` | 暂停/继续生活时钟 |
| `/fish sleep [分钟]` | 让它现在去睡；可定 1～1440 分钟的闹钟 |
| `/fish wake` | 在非固定睡眠时段叫醒它并开始一次新的清醒；精力值为 0 时不会启动（消息仍能叫醒她） |
| `/fish notebook` | 看记事本最近的内容 |

也可以直接新建会话，agent preset 选「超级困的大肥鱼」。它同样会自动带上人格、记事本和「手机」。

QQ 私聊绑定的是当前 Profile 里配置的 QQBot。插件只接管老大的一对一私聊（包括当前已有的一对一对话），不接管群聊；接管后该 QQ 会话里回复老大的就是大肥鱼。若 QQBot 保存了多个 c2c 私聊，请设置 `bossOpenId` 指定老大。

## 可选配置

在 profile 的 `cordis.patch.yml` 里覆盖 `super-sleepy-fish` 这一行的 `config`（或通过插件管理提供的配置入口，如果当前 DSH 版本显示它）。时间单位见字段名；路径支持 `~/`。

| 字段 | 默认值 | 说明 |
|---|---|---|
| `timezone` | 系统时区（本机为 `Asia/Shanghai`） | IANA 时区，固定睡眠按它计算 |
| `fixedSleepStart` / `fixedSleepEnd` | `01:00` / `09:00` | 每天固定睡眠时段，支持跨午夜（如 `23:00`–`07:00`） |
| `idleSleepDelayMinutes` | `3` | 聊天结束后多久自然犯困 |
| `daytimeNapMinMinutes` / `daytimeNapMaxMinutes` | `5` / `120` | 自然醒的小睡范围 |
| `tickIntervalSeconds` | `10` | 生活时钟检查间隔 |
| `maxActivityMinutes` | `15` | 一次自主清醒的最长基准时间；实际上限按设置页的精力值缩放 |
| `maxWakesPerHour` | `6` | 一小时内的自主清醒次数基准；实际按精力值缩放 |
| `retryAfterErrorMinutes` | `15` | 醒来会话出错后的重试等待 |
| `proactiveMinIntervalMinutes` / `proactiveMaxPerDay` | `20` / `8` | 主动 QQ 联系的冷却与每日上限 |
| `notebookPromptChars` | `12000` | 放进系统提示的记事本内容上限，保留长期记忆和最新记录 |
| `notebookArchiveAtChars` / `notebookKeepChars` | `50000` / `30000` | 记事本超过多少字符开始把旧的「生活记录」移入归档，以及主文件保留多少 |
| `photoRoots` | 自动：本机照片图库的 `originals` 目录（没有则 `~/Pictures`） | 可看照片/视频的根目录数组；支持 `~/` |
| `maxPhotoPick` | `10` | 一次最多挑几个（视频仍封顶 3 个） |
| `maxBilibiliResults` | `5` | B 站搜索最多返回几个结果 |
| `bilibiliSearchTimeoutMs` | `8000` | 单次 B 站公开搜索请求超时；412 会换匿名 Cookie 自动重试一次，工具总超时是它的两倍再加 5 秒 |
| `bossAwayThresholdSeconds` | `300` | 键鼠空闲超过多少秒就算老大不在电脑前；看视频时优先按视频状态判断 |
| `respectBossFocus` | `true` | 老大在工作或状态不明时，拦下所有主动 QQ 消息（不占主动联系额度）；关闭后只靠提示词约束 |
| `headlessChromePath` | 空（自动查找 Chrome / Chromium / Edge / Brave） | 指定 `fish_headless_watch` 使用的无头浏览器可执行文件路径 |
| `qqbotPrefsPath` | `~/.dsh-qqbot/model-prefs.json` | QQBot 持久化的会话映射文件 |
| `bossOpenId` | 空 | QQBot 的 c2c openid；只有一个私聊时可留空自动识别，多个时必须指定 |
| `phoneEnabled` | `true` | 是否启用 QQ 手机 |
| `phoneDeliveryTimeoutSeconds` | `120` | 交给 QQBot 会话后等待其回合一结束的时间上限；超时按「已交给 QQ 手机、可能还在发送/排队」处理，主动联系额度保留、不退款 |
| `commandsEnabled` | `true` | 是否注册 `/fish` 命令 |
| `modelProvider` / `model` | 空（使用 DSH 默认模型） | 自主清醒会话使用的模型；两项要一起填 |
| `agentPreset` | `super-sleepy-fish` | 自主清醒会话使用的 preset；找不到会退回 `standard` |
| `workspaceDir` | `<dataDir>/workspace` | 自主清醒会话的工作目录（也会注册成侧边栏工作区） |
| `dataDir` | `~/.dsh/super-sleepy-fish` | 记事本、归档、历史、无头浏览器截图与 `state.json` 的目录 |

> 精力值和活动开关保存在界面设置的 `settings.json` 中，不在 profile 的 `config` 里；`idleSleepDelayMinutes`、`maxActivityMinutes`、`maxWakesPerHour`、`daytimeNapMinMinutes` / `daytimeNapMaxMinutes` 是精力 30 时的基准值。

最小覆盖例子：

```yaml
- id: super-sleepy-fish
  config:
    daytimeNapMinMinutes: 10
    proactiveMinIntervalMinutes: 30
    photoRoots:
      - ~/Pictures/我的照片
```

## 数据与隐私

默认数据在 `~/.dsh/super-sleepy-fish/`：

- `notebook.md`：大肥鱼的共享记事本（人类可读 Markdown）。
- `notebook-archive.md`：记事本变长后被整理出去的旧生活记录。
- `state.json`：生物钟、下次醒来、闹钟、主动联系冷却等生活状态。
- `history.jsonl`：界面「历史记录」里的生活事件流（记事本日记条目会实时合并展示，不重复写入这里）。
- `settings.json`：设置页保存的全局人格提示词、精力值和自主活动开关。
- `headless/`：无头浏览器看视频时截下的画面（最多 3 张/次），鱼可以用 `read_image` 看，之后可手动清理。
- `derived-photos/`：HEIC 相机照片转出来的 JPEG 查看缓存（带原图地址 sidecar），用于 `read_image` 和鱼窝预览；可手动清理，下次需要会重新生成。
- `workspace/`：自主清醒会话的工作目录。

数据会去哪里（很重要）：

- **模型提供方**：大肥鱼每次调用模型时，系统提示（包含记事本的最新内容、长期记忆和设置页里的全局人格提示词）、对话历史及工具结果都会发给当前配置的模型提供方（`modelProvider`/`model`，未配置则是 DSH 默认模型）。照片、无头浏览器截图、DSH 聊天记录摘录、电脑活动感知结果也会作为模型输入发给该提供方。默认的 DSH 模型路由不是本地模型。
- **电脑活动感知**：`fish_check_boss_activity` 只调用本机只读接口：用 `ioreg` 读取 HID 空闲秒数，用 JXA/AppKit 读取最前台应用的名称、bundle id 和 pid；当前台是 Chrome / Safari 时再用 AppleScript 读取该浏览器当前标签页的 URL 和标题，用来判断是不是在视频网站。它不会截屏、读窗口内容、读输入内容、移动鼠标、按键或切换应用。**首次在 Chrome / Safari 前台时 macOS 可能会弹出自动化授权**；拒绝或读取失败时，该浏览器会被保守地当作 `working`（不重试、不打扰）。读取到的应用名/视频链接等元数据会发给模型。
- **DSH 聊天记录**：`fish_read_dsh_chats` 通过 DSH 的 `sessionQuery.listSessions/readSession` 只读打开普通会话，过滤掉鱼自己的独处工作区/鱼 preset/种子/子代理/分叉会话；只提取 `source.kind = user` 的消息和之后最后一条助手文字，每条最多截取 600 字和 420 字；去掉思考块和工具调用。每次清醒最多读 1～5 条，只向历史记录写「看了几条」摘要，不写聊天正文。这些摘录会进入当次模型请求；聊天记录可能很敏感，请只在愿意让当前模型看到时使用。
- **本机图库**：`fish_photos_pick` 只在本地随机挑路径，不带你填写的内容上网；真正「看」照片发生在 `read_image`，此时图片会进入模型输入。图库目录本身只从 `photoRoots` 读取；相机判定要读本机 `sips` 的元数据（不上网）。照片看过之后，完整本地地址会写入 `history.jsonl` 与 `notebook.md`，并随模型请求发给当前模型提供方；鱼窝通过需要 DSH 登录的 `/super-sleepy-fish/api/photo` 读取缩略图/原图，只允许 `photoRoots`、`headless/` 与 `derived-photos/` 下的 JPG / PNG / WebP / GIF / HEIC（HEIC 由本机转换后返回 JPEG）。
- **发照片**：`fish_send_photo` 会把选中的已看过照片临时复制到 QQBot 的媒体目录（默认 `~/.dsh-qqbot/media/`，遵循 `QQBOT_DATA_DIR`），由 QQ 会话里的 `qqbot_send_file` 发送；交接完成后（或排队超时后的回合真正结束）自动删除临时副本。照片本身会经 QQ 发给老大；QQBot 的最终送达回执不由本插件直接持有。
- **Bilibili 与网页**：`fish_bilibili_search` 把搜索关键词发给 `api.bilibili.com` 的公开搜索接口。为了降低常见的 HTTP 412 风控，它会先向 `api.bilibili.com/x/frontend/finger/spi` 获取匿名的 `buvid3` / `buvid4` 设备 Cookie，再带普通 Chrome UA 和 Referer 搜索；412 会自动作废 Cookie、换一份匿名 Cookie 重试一次。它只发送搜索关键词和匿名设备 Cookie，不读取老大的 B 站账号或浏览器 Cookie。`fish_headless_watch` 会启动一个**独立、临时的无头 Chrome**（静音、用临时 profile、不共享老大的登录状态和 Cookie），访问视频网页和视频 CDN；页面文字、视频信息和截图也会作为模型输入，临时 profile 在结束后删除。
- **QQ**：主动联系会把草稿或照片指令注入现有 QQBot 的老大私聊会话，让大肥鱼发出去，消息和照片因此经过 QQBot 到 QQ。QQBot 的投递回执不由本插件直接持有。
- **CUA**：鱼的继承工具白名单已移除 `cua_run_code`，插件不会申请或使用 CUA 操作电脑；它只用上面的只读感知、无头浏览器和 DSH 会话读取。

本插件不额外添加遥测、不上传数据到自建服务，也不把记事本写到 `~/.dsh/super-sleepy-fish/` 之外——但记事本内容会随模型请求离开本机，请只让它看到你愿意交给该模型的内容。

## 角色与设计默认值

需求文档中留待确认的几点，这一版采用以下保守默认值：

- **睡眠优先级**：固定睡眠 `01:00–09:00` 优先级最高，闹钟和自然醒都顺延到 `09:00`。
- **消息唤醒**：老大的 QQ 消息立即把大肥鱼临时叫醒；回完话、安静下来后继续按固定睡眠或犯困规则睡。
- **人格细节**：软乎乎、孩子气、会撒娇但简短自然；叫「老大」，像亲近的爸爸和孩子；犯困是最大的特点，但不堆砌同一句口头禅。
- **记忆管理**：不主动遗忘；主记事本超出阈值时把最早的「生活记录」原样归档到旧日记录，长期记忆单独保留。提示只放长期记忆与最新记录。
- **主动联系频率**：由大肥鱼自己判断是否联系；Host 做 20 分钟冷却、每日 8 条上限，并在 `respectBossFocus` 下把 `working` / `unknown` 时的主动消息拦下（不扣额度）。找不到适合时机时，不主动发。

## 文件结构

- `index.js`：DSH Host 适配层：生活引擎装卸、人格与工具注入、QQBot 会话桥、`/fish` 命令。
- `client.js`：浏览器端侧栏入口与「鱼窝」主页面（状态、记事本、历史、设置四个页签和设置保存表单）。
- `lib/life.js`：生物钟/睡眠/清醒状态机（可注入时钟与 runner，便于单测）。
- `lib/notebook.js`：Markdown 记事本、归档与搜索。
- `lib/phone.js`：从 QQBot 持久化映射解析老大私聊、生成消息和照片的转发提示。
- `lib/photos.js` / `lib/bilibili.js`：本地图库采样、照片地址记录、受控预览与 B 站公开搜索。
- `lib/camera-photos.js`：相机照片识别（`sips` 的 make/model）、HEIC 转 JPEG 缓存与查看副本还原。
- `lib/boss-activity.js`：只读的电脑活动感知与「是否适合搭话」策略。
- `lib/boss-chats.js`：从 DSH 会话服务提取老大最近的聊天摘录与 1～5 条限制。
- `lib/headless-watch.js`：隔离的无头 Chrome 视频观看、播放进度、页面信息和截图。
- `lib/energy.js`：精力值对独处上限、犯困时间、醒来频率和自然小睡范围的换算。
- `lib/settings.js`：设置校验、人格提示词 / 精力 / 活动开关的持久化。
- `lib/fish-tools.js` / `lib/persona.js`：大肥鱼工具与角色提示。
- `test/*.test.mjs`：用 Node 内置测试运行器覆盖时间、记事本、状态机、手机解析、图库与 B 站映射等纯逻辑。

运行单测：

```bash
cd dsh-super-sleepy-fish
node --test test/*.test.mjs
```

## 已知限制

- QQ 主动消息通过 QQBot 已绑定的私聊会话转发：Host 会把草稿注入该会话，让大肥鱼把它发出去。这会多出一个 QQBot 会话回合，且 QQBot 需要已绑定且可正常收发；多个私聊时需 `bossOpenId`。插件只能确认「已交给 QQBot 会话」，不能确认 QQ 平台最终送达；回合超时会返回 `queued` 状态（可能还在发送/排队），主动联系额度已占用，不会自动重试，请先别重复发。
- 相机照片判定依赖 macOS 的 `sips` 元数据：JPG / HEIC 同时有相机 Make 和 Model 才会被选中；保存的网图如果恰好保留了相机 EXIF 也可能被当作相机照片。非 macOS 或 `sips` 不可用时不会挑相机照片（不会退回到 PNG 截图或网图）。HEIC 转 JPEG 也需要 macOS 的 `sips`。
- 除相机照片外，`read_image` 看过的无头浏览器截图也会被记为照片记录并可以预览。照片地址是鱼实际调用 `read_image` 时自动记录到 `history.jsonl` 和小记末尾的；如果她只是挑出照片没看、看了图库以外的图片，或者某张照片被移走了，记录就不会有对应预览。预览只服务 `photoRoots`、`headless/` 和 `derived-photos/` 内、单个不超过 30MB 的 JPG / PNG / WebP / GIF / HEIC。
- 发照片只在自主清醒时可用（`fish_send_photo`）；需要已绑定的 QQBot 私聊、开着的「主动找老大 / 分享」开关和老大不在 working/unknown。它和普通主动消息共用 20 分钟冷却/每日额度，一次最多 3 张；QQ 会话必须额外允许 `qqbot_send_file` 才能由转发回合完成发送。
- `fish_check_boss_activity` 只支持 macOS；其他平台、命令失败或无法读取时返回 `unknown`，按忙碌处理，不主动发消息。当前只能自动识别 Chrome / Safari 的视频标签页；其他浏览器或其他播放器通常只当作 `working`（安全但不陪看），已知视频播放器应用可识别为 `watching_video`。
- B 站搜索使用公开接口，接口限流、网络状况和搜索结果由 B 站决定。搜索前会获取匿名 buvid Cookie 并在 412 时自动重试一次，但 IP/请求频率风控仍可能让搜索暂时失败；**这不是 B 站打不开**（视频页面和搜索页实测都能访问），稍后再试或先看无头浏览器页面即可。无头看视频需要本机 Chrome / Chromium，页面可能需要登录或遇到风控，这时只返回页面截图/文字；不会替老大登录，也不使用老大的 Cookie。
- DSH 聊天记录活动依赖 `sessionQuery` 服务；服务不可用时工具会说明并仍按「看完就困」处理。它最多读取 18 个最新的普通会话来凑最近 1～5 条消息，很旧的会话可能不会出现在这次摘录里。
- 活动开关对鱼自己的工具立即生效（例如关闭「看视频」后下一次调用会被拒绝）；「其它小探索」是继承工具白名单，设置后在下一次醒来/新会话才会真正移除。设置页写明了这一点。
- 精力值改为 0 时，正在进行的自主清醒会被「精力耗尽」打断并去睡；在聊天的回复途中会等这一轮回复完再睡。把精力从 0 调高时，如果她正因 0 精力而延长休息，会立刻醒来（固定睡眠时段除外）。
- 固定睡眠与到点唤醒依赖宿主进程持续运行；进程关闭期间不会主动发消息，重启后会根据 `state.json` 与当前时间恢复（错过多次唤醒只补最近一次生活状态）。
- 界面入口在左侧栏的「超级困的大肥鱼」。无头浏览器截图会留在 `headless/`，不会自动删除；可以在界面历史或记事本里看到每次活动的摘要。
