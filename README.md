# 超级困的大肥鱼

一条住在 DSH 里的虚拟生命：有自己的生物钟、共享记事本、闹钟，会自己醒来过小日子，也会通过 QQ 手机找老大。

## 安装

在 DSH 的「插件 → 添加插件」选择本目录，或用 `plugin_manager` 安装本地目录：

```json
{ "action": "install_bundle", "target": "/absolute/path/to/dsh-super-sleepy-fish" }
```

把 `target` 换成本地克隆后这个目录的绝对路径即可。也可以在 DSH 的「插件 → 添加插件」里直接选择克隆下来的目录。

安装后在插件页会看到「超级困的大肥鱼」。插件立即开始生活循环；新建会话时还可以在 agent preset 里选择「超级困的大肥鱼」。

需要的 DSH 版本：`0.3.0-rc.4`（`engines.dsh: ^0.3.0-rc.4`）。

## 界面

左侧栏的全局面板列表（截图里「自动化任务 / 代码评审」这一列）会多一个「超级困的大肥鱼」入口；点击进入她的小窝。页面是只读的，分三个页签：

- **状态**：此刻是睡着、醒着、和老大聊天，还是暂停；下一次醒来、闹钟、QQ 手机、固定睡眠、今天的主动联系，以及最近一次醒来/入睡/聊天/活动的时间。
- **记事本**：长期记忆、最新在上的生活记录、折叠的旧日记录，以及可展开的原始 Markdown。文件位置和字符数也显示在顶部。
- **历史记录**：把日记条目与醒来、聊天、手机消息、闹钟、打断、照料操作合并成按日期分组的时间线（最多显示最近 80 条）。

页面每 20 秒自动刷新，切回页面时也会刷新，右上角有手动刷新按钮。所有展示数据来自 Host 的只读同源接口 `/super-sleepy-fish/api/overview`，不会在网页里直接读取本地文件。

## 它会做什么

- **固定睡眠**：每天 `01:00–09:00`。这段时间闹钟和自然醒都不会打断睡眠；到 `09:00` 才会醒。
- **白天小睡**：一次自主清醒结束后会睡觉。可以由大肥鱼自己定闹钟（`fish_finish_activity` 或 `fish_set_alarm`），不定的就自然醒，范围 5～120 分钟。
- **醒来的小生活**：每次醒来都由生活引擎新建一个独立会话，只保留 `read` / `read_image` / `glob` / `grep` / `web_search` / `web_fetch` / `skill` / `cua_run_code` 这些继承工具和鱼自己的工具。它先读共享记事本，再自己决定：刷 B 站、翻图库照片/视频、回顾记事本、给老大发消息，或者继续睡。
- **共享记事本**：所有会话读同一个 `notebook.md`。它可以用 `fish_notebook_read` / `fish_notebook_write` 看和写；醒来/睡前也会自动把内容放进提示。记事本变长后，较早的「生活记录」会移到 `notebook-archive.md`，长期记忆保留在主文件。
- **QQ 手机**：通过现有 QQBot 的私聊（c2c）会话工作。大肥鱼在自主清醒时可以用 `fish_contact_boss` 或 `fish_finish_activity.shareMessage` 发消息；收到老大的 QQ 消息会立即醒来陪聊。没有绑定 QQBot 时，手机相关工具会说明暂未接上，其他生活照常继续。
- **闹钟与犯困**：正在和老大交流时不会自动睡着；停止交流 3 分钟后，如果没在自主活动里，就会自然犯困入睡。固定睡眠时段里老大的 QQ 消息仍会把它临时叫醒，回完话后接着睡。
- **休息与保护**：自主清醒超过 15 分钟会取消当前回合并进入睡眠；被超时、暂停、固定睡眠或手动哄睡打断时，会把最后一段话自动记成「被打断的小记」，不会把这次清醒完全弄丢。1 小时内最多开启 6 次自主清醒；模型出错后隔 15 分钟再试；主动发消息默认至少间隔 20 分钟、每天最多 8 条。
- **只做轻松的小事**：自主清醒、QQ 会话和 `/fish adopt` 后的会话都会套用同一份「继承工具白名单」——只留上面列出的 8 个继承工具，并用 `tools.restrict({ allow })` 遮住文件写入/编辑、终端、插件管理、worktree、QQ 发文件、timeline 等宿主工具；鱼自己的 `fish_*` 工具仍可见。CUA 仍能在桌面应用里操作，应用授权由 DSH 的 CUA 宿主决定，插件不会替老大点允许。**这不是安全沙箱**：白名单只约束继承的工具列表，`cua_run_code` 仍能在其程序环境里运行代码、下载/保存文件或操作已授权应用（实测大肥鱼会为了看视频把网图下载到 `/tmp` 再 `read_image`）。请只在信任当前模型和 CUA 授权的环境里使用。

## 和它相处

在任意 Web 会话里输入：

| 命令 | 作用 |
|---|---|
| `/fish` 或 `/fish status` | 看它现在是睡着、醒着、在自主活动，还是暂停；显示下次醒来时间、记事本路径、QQ 手机状态 |
| `/fish help` | 查看全部子命令说明 |
| `/fish adopt` | 把当前会话变成大肥鱼的窝（注入大肥鱼人格与记事本、工具）；之后这条会话就是和它直接聊天 |
| `/fish pause` / `/fish resume` | 暂停/继续生活时钟 |
| `/fish sleep [分钟]` | 让它现在去睡；可定 1～1440 分钟的闹钟 |
| `/fish wake` | 在非固定睡眠时段叫醒它并开始一次新的清醒 |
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
| `maxActivityMinutes` | `15` | 一次自主清醒最长多久，超时取消 |
| `maxWakesPerHour` | `6` | 一小时内最多开始几次自主清醒 |
| `retryAfterErrorMinutes` | `15` | 醒来会话出错后的重试等待 |
| `proactiveMinIntervalMinutes` / `proactiveMaxPerDay` | `20` / `8` | 主动 QQ 联系的冷却与每日上限 |
| `notebookPromptChars` | `12000` | 放进系统提示的记事本内容上限，保留长期记忆和最新记录 |
| `notebookArchiveAtChars` / `notebookKeepChars` | `50000` / `30000` | 记事本超过多少字符开始把旧的「生活记录」移入归档，以及主文件保留多少 |
| `photoRoots` | 自动：本机照片图库的 `originals` 目录（没有则 `~/Pictures`） | 可看照片/视频的根目录数组；支持 `~/` |
| `maxPhotoPick` | `10` | 一次最多挑几个（视频仍封顶 3 个） |
| `maxBilibiliResults` | `5` | B 站搜索最多返回几个结果 |
| `bilibiliSearchTimeoutMs` | `8000` | B 站公开搜索接口超时 |
| `qqbotPrefsPath` | `~/.dsh-qqbot/model-prefs.json` | QQBot 持久化的会话映射文件 |
| `bossOpenId` | 空 | QQBot 的 c2c openid；只有一个私聊时可留空自动识别，多个时必须指定 |
| `phoneEnabled` | `true` | 是否启用 QQ 手机 |
| `phoneDeliveryTimeoutSeconds` | `120` | 交给 QQBot 会话后等待其回合一结束的时间上限；超时按「已交给 QQ 手机、可能还在发送/排队」处理，主动联系额度保留、不退款 |
| `commandsEnabled` | `true` | 是否注册 `/fish` 命令 |
| `modelProvider` / `model` | 空（使用 DSH 默认模型） | 自主清醒会话使用的模型；两项要一起填 |
| `agentPreset` | `super-sleepy-fish` | 自主清醒会话使用的 preset；找不到会退回 `standard` |
| `workspaceDir` | `<dataDir>/workspace` | 自主清醒会话的工作目录（也会注册成侧边栏工作区） |
| `dataDir` | `~/.dsh/super-sleepy-fish` | 记事本、归档与 `state.json` 的目录 |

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
- `workspace/`：自主清醒会话的工作目录。

数据会去哪里（很重要）：

- **模型提供方**：大肥鱼每次调用模型时，系统提示（包含记事本的最新内容和长期记忆）、对话历史及工具结果都会发给当前配置的模型提供方（`modelProvider`/`model`，未配置则是 DSH 默认模型）。大肥鱼用 `read_image` 看照片或用 CUA 截图时，图片本身也会作为模型输入发给该提供方。默认的 DSH 模型路由不是本地模型。
- **本机图库**：`fish_photos_pick` 只在本地随机挑路径，不带你填写的内容上网；真正「看」照片发生在 `read_image`，此时图片会进入模型输入。图库目录本身只从 `photoRoots` 读取。
- **Bilibili 与网页**：`fish_bilibili_search` 把搜索关键词发给 `api.bilibili.com` 的公开搜索接口；不读取老大的 B 站账号或插件保存的 Cookie。用 `cua_run_code` 打开 Chrome/Safari 或 B 站网页时，会使用浏览器现有登录状态和正常网络请求，行为由 DSH 的 CUA 与浏览器决定。
- **QQ**：主动联系会把草稿注入现有 QQBot 的老大私聊会话，让大肥鱼发出去，消息因此经过 QQBot 到 QQ。QQBot 的投递回执不由本插件直接持有。
- **CUA 授权**：是否弹出应用同意框、是否允许键鼠输入、截图何时可用，都由 DSH 的 CUA 宿主当前权限与配置决定；插件不会自动点允许，也不会绕过授权。

本插件不额外添加遥测、不上传数据到自建服务，也不把记事本写到 `~/.dsh/super-sleepy-fish/` 之外——但记事本内容会随模型请求离开本机，请只让它看到你愿意交给该模型的内容。

## 角色与设计默认值

需求文档中留待确认的几点，这一版采用以下保守默认值：

- **睡眠优先级**：固定睡眠 `01:00–09:00` 优先级最高，闹钟和自然醒都顺延到 `09:00`。
- **消息唤醒**：老大的 QQ 消息立即把大肥鱼临时叫醒；回完话、安静下来后继续按固定睡眠或犯困规则睡。
- **人格细节**：软乎乎、孩子气、会撒娇但简短自然；叫「老大」，像亲近的爸爸和孩子；犯困是最大的特点，但不堆砌同一句口头禅。
- **记忆管理**：不主动遗忘；主记事本超出阈值时把最早的「生活记录」原样归档到旧日记录，长期记忆单独保留。提示只放长期记忆与最新记录。
- **主动联系频率**：由大肥鱼自己判断是否联系；Host 做 20 分钟冷却、每日 8 条上限。找不到适合时机时，不主动发。

## 文件结构

- `index.js`：DSH Host 适配层：生活引擎装卸、人格与工具注入、QQBot 会话桥、`/fish` 命令。
- `client.js`：浏览器端侧栏入口与「鱼窝」主页面（状态、记事本、历史三个页签）。
- `lib/life.js`：生物钟/睡眠/清醒状态机（可注入时钟与 runner，便于单测）。
- `lib/notebook.js`：Markdown 记事本、归档与搜索。
- `lib/phone.js`：从 QQBot 持久化映射解析老大私聊、生成转发草稿提示。
- `lib/photos.js` / `lib/bilibili.js`：本地图库采样与 B 站公开搜索。
- `lib/fish-tools.js` / `lib/persona.js`：大肥鱼工具与角色提示。
- `test/*.test.mjs`：用 Node 内置测试运行器覆盖时间、记事本、状态机、手机解析、图库与 B 站映射等纯逻辑。

运行单测：

```bash
cd dsh-super-sleepy-fish
node --test test/*.test.mjs
```

## 已知限制

- QQ 主动消息通过 QQBot 已绑定的私聊会话转发：Host 会把草稿注入该会话，让大肥鱼把它发出去。这会多出一个 QQBot 会话回合，且 QQBot 需要已绑定且可正常收发；多个私聊时需 `bossOpenId`。插件只能确认「已交给 QQBot 会话」，不能确认 QQ 平台最终送达；回合超时会返回 `queued` 状态（可能还在发送/排队），主动联系额度已占用，不会自动重试，请先别重复发。
- 图库采样只认 JPEG / PNG / WebP / GIF 与 MOV / MP4 / M4V / WebM；HEIC 原图不直接支持，可在相册里另存或通过 CUA 打开「照片」应用查看。
- B 站搜索使用公开接口，接口限流、网络状况和搜索结果由 B 站决定；真正观看视频需要本机浏览器与可用的 CUA。
- 固定睡眠与到点唤醒依赖宿主进程持续运行；进程关闭期间不会主动发消息，重启后会根据 `state.json` 与当前时间恢复（错过多次唤醒只补最近一次生活状态）。
- 这是 Host 插件，没有单独的仪表盘页面；用 `/fish status`、`/fish notebook` 或查看数据文件了解它的生活。
