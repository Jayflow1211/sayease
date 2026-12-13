# SayEase Desktop — Marketing, Distribution, Scaling

* **最近更新**：2026-12-13
* **产品**：Windows 桌面端（`SayEase-Setup-0.1.0.exe`，约 10 MB，装到 `%LOCALAPPDATA%\SayEase`）。macOS 直接分发 `.dmg` 尚未就绪。
* **定价**：免费 30 分钟；Pro Monthly `$8.49`；Pro Annual `$82`（约 `$6.83`/月）。14 天退款。
* **下载页**：`https://sayease.pages.dev/app`（域名切到 `sayease.work` 后改为 `https://sayease.work/app`）。
* **与扩展计划的关系**：Chrome 扩展的种子与 100 付费用户计划仍在 [`growth-and-launch-plan.md`](./growth-and-launch-plan.md)。本文只覆盖桌面端怎么被找到、怎么装上、怎么在付费后扩量。

桌面端卖的不是「浏览器里的麦克风」，而是：**在 Slack、Gmail、VS Code、Notion、Word 和任何输入框里，按一次 Right Alt，说出的话变成写好的文字。**

---

## 1. 定位

| 对谁说 | 一句话 | 不要说 |
| :--- | :--- | :--- |
| 知识工作者（邮件、Slack、文档） | 按一下键，把口头草稿变成能发出去的文字。 | 模型名、本地/云端开关、WER。 |
| 工程师 / 创始人 | 在 IDE 和聊天窗口里口述，不用切走焦点。 | 「又一个 Whisper 套壳」。 |
| 从 Chrome 扩展过来的人 | 扩展只管网页。桌面端管所有软件。 | 把桌面端说成扩展的附属品。 |

对外隐私口径与产品原则一致：**音频处理后不保留、不用于训练。** 不要在广告里承诺「100% 离线」或「音频永不离开设备」。当前默认是云端转写加智能排版，离线只是静默回退，消费者界面不暴露引擎。

对标：Wispr Flow、Typeless（全局热键 + 排版）、Superwhisper（本地隐私溢价）。SayEase 的可讲差异是薄安装包、免注册试用额度、以及和 Chrome 扩展共用同一套 Pro。

---

## 2. Marketing

前 10 个陌生人付费之前不投广告。桌面端比扩展多一道安装摩擦（SmartScreen、麦克风、辅助功能/热键），冷启动只做能对话的渠道。

### 2.1 三条内容，反复用

每条 15–20 秒，真人屏幕，不要幻灯片。

1. **Slack**：口语里的「嗯、不对，改成明天」变成一句干净消息，光标还在原处。
2. **Gmail**：一段口语变成有称呼、正文、落款的邮件。
3. **VS Code / 任意桌面软件**：说明扩展做不到的地方——非浏览器窗口。

标题公式：`Hold Right Alt. Talk. It's already typed.` 商店和落地页用英文。中文渠道只用于找兼容性反馈，不作为付费主战场。

### 2.2 渠道顺序

| 顺序 | 渠道 | 动作 | 成功标准 |
| :--- | :--- | :--- | :--- |
| 1 | 已有 waitlist | 查 D1 `waitlist` 里 `os = windows` 的邮箱，发下载链接和 3 步：安装、允许麦克风、在记事本按 Right Alt。 | 发出去的人里 ≥30% 完成一次成功听写。 |
| 2 | Chrome 扩展侧边栏 `Get App` | 扩展用户已经信任产品。桌面端文案只讲「所有软件，不只是网页」。 | 扩展周活里点下载的比例；下载后 7 日仍打开。 |
| 3 | Reddit：`r/SideProject`、`r/productivity`、`r/windows` | 发第 3 条演示（非浏览器）。不进 `r/ChatGPT` 硬广。 | 帖子没被删，且出现「怎么装 / 热键冲突」的具体回复。 |
| 4 | YouTube / 短视频 | 同一条 20 秒成片挂到下载页和以后的 Product Hunt。 | 播放到结尾 ≥40%，描述栏链接有点击。 |
| 5 | Product Hunt / Show HN | 等门槛，不按日历。见第 4 节。 | 首日安装可支持，结账和退订都走得通。 |

导航站、对比页（「Wispr Flow alternative」）、多语言 SEO 放到有 15 个桌面付费用户之后。在那之前页面没人维护，也不会带来能对话的用户。

### 2.3 漏斗口径

桌面端单独看，不和扩展安装数混在一张表里：

1. 下载页访问
2. 安装包下载
3. 首次打开并完成 onboarding（含一次试听写）
4. 次日仍有一次成功插入
5. 免费分钟用过半
6. 发起 Checkout
7. Pro 生效
8. 30 日仍为 Pro（没在周期内取消）

激活定义：**安装后 24 小时内，至少一次听写被插入到其他应用。** 只打开托盘不算激活。

---

## 3. Distribution

### 3.1 现在就用的路径

- **Windows**：官网直接下发 NSIS 安装包。用户级安装，不弹 UAC。更新前先靠「重新下载安装包」；自动更新还没接上，对外不要写 “auto-updates”。
- **Chrome → Desktop**：扩展里的 `Get App` 把人送到下载页，不在扩展里内嵌安装包。
- **macOS**：下载页保持 Early Access / waitlist。没有签名公证的 `.dmg` 之前不发公开下载，避免「下载了打不开」的差评。

### 3.2 分发阻塞项（按会不会挡住陌生人）

| 阻塞 | 为什么影响获客 | 在规模化之前要到哪一步 |
| :--- | :--- | :--- |
| Windows SmartScreen「未知发布者」 | 冷流量在安装页流失。种子用户可以手点 More info → Run anyway。 | 投广告或 Product Hunt 之前完成代码签名（Azure Trusted Signing 或 OV）。 |
| 麦克风权限和热键说明 | 装完不会用 = 没有激活。 | 下载页和首封邮件写清：允许麦克风，在记事本按一次 Right Alt 再按一次。 |
| 没有应用内更新 | 修一个热键 bug 就要让每个人重下。 | 公开扩量前接上签名自动更新。 |
| macOS 未签名 | 直接分发会被 Gatekeeper 拦住。不上 Mac App Store（沙箱不允许全局热键和自动粘贴）。 | Apple Developer + notarize 之后再开 macOS 下载。 |

不做的分发：Microsoft Store（热键和粘贴审核成本高，和现有安装器重复）、Mac App Store、在扩展 zip 里塞桌面安装包。

### 3.3 安装后的唯一要求

种子用户收到的是三步，不是功能列表：

1. 运行 `SayEase-Setup-0.1.0.exe`，SmartScreen 选仍要运行。
2. 用 Google 登录，允许麦克风。
3. 打开记事本，按 Right Alt，说一句话，再按一次。文字出现即成功。请把没出现的应用名回信。

---

## 4. Scaling

扩量顺序是 **能退订 → 能签名安装 → 能扛住转写额度 → 再买流量**。反过来做会在差评、拒付和 Groq 429 上停住。

### 4.1 付费单位经济

云端转写大约 `$0.004–$0.006`/分钟。`$8.49` 月费在用户每月口述约 1,400 分钟以内仍为正毛利；更重的用户靠年付（`$82`）和 14 天退款把不合适的人滤掉。免费 30 分钟是获客成本，不是无限额度。

Groq Free 大约 **20 次/分钟、2,000 次/天**。这是公开曝光的硬顶。Product Hunt 之前要么升到可用的付费档，要么准备超限时的明确失败提示和告警（`alerts@sayease.work`）。本地回退只能保证「还能打出字」，不能当成公开日的质量承诺。

### 4.2 三个阶段

数字是桌面端自己的，不把 Chrome 安装算进来。

| 阶段 | 付费用户 | 做什么 | 停止条件 |
| :--- | :--- | :--- | :--- |
| A. 种子 | 0 → 10 | waitlist + 扩展 `Get App` + 一对一修「这个软件贴不进去」。 | 10 个陌生人付费前不投广告。 |
| B. 社区 | 10 → 40 | 三条短视频、Reddit、下载页挂视频。开始记激活率和退订原因。 | SmartScreen 仍是未知发布者时不买安装量。 |
| C. 公开曝光 | 40 → 100 | Product Hunt、Show HN、对比页。目标约 100 付费，和扩展计划同一个收款门槛。 | 退订、退款、429 告警任一没演练过就不上 PH。 |

PH / Show HN 的门槛（同时满足）：

1. 至少 10 个不是朋友的桌面 Pro。
2. 应用内可以订阅，也可以退订（下一节）。
3. 一笔真实扣款、一笔周期末取消、一笔 14 天退款都在桌面端看到权益变化。
4. 安装包已签名，或你接受 PH 当天手工指导 SmartScreen 并写进首评回复。
5. Groq 额度或超限告警已确认。

### 4.3 规模化时看的四个数

- **激活率**：下载 → 24 小时内成功插入。低于 25% 时先改安装后指引，不加渠道。
- **免费用尽到结账**：用过半免费分钟的人里发起 Checkout 的比例。
- **首月留存**：付费后 30 天仍为 Pro。周期末取消高，说明热键或某个应用粘贴不稳，不是定价问题。
- **每付费用户的转写分钟**：用来判断 Groq 账单会不会吃掉 `$8.49`。

一个 Google 账号的 Pro 应同时打开 Chrome、Windows、以后的 macOS。这依赖 D1 里把 `google_sub` / email 和 Paddle `subscription_id` 连起来（见 [`PRE-LAUNCH-CHECKLIST.md`](./PRE-LAUNCH-CHECKLIST.md) 第 2 节）。在这张表落地之前，不要对扩展用户和桌面用户各卖一份 Pro。

---

## 5. 待开发：订阅和退订

这是桌面端商业化的待开发功能，优先级高于语音唤醒以外的路线图项，也是第 4 节阶段 B 之后的前置条件。服务端已能处理 Paddle 的 `subscription.canceled` 和已批准退款（见 [`sayease-paddle-unsubscription.md`](./sayease-paddle-unsubscription.md)）。缺的是桌面端自己的入口和状态展示。

### 5.1 现在有什么

- Onboarding 的定价步可选 Free / Pro Monthly / Pro Annual，付费会 `POST /v1/checkout` 并打开浏览器，付完后轮询到 Pro 再进入欢迎页。
- 主窗口对免费用户有 Upgrade。它现在打开官网定价区 `https://sayease.pages.dev/#pricing`，不是应用内结账。
- Settings 的 Account 只显示 Google 邮箱，没有方案、续费日、升级或退订。
- Pro 用户侧栏只显示 `SayEase Pro ✓`，没有管理订阅。

### 5.2 订阅（Subscribe）

- Settings → Account，以及侧栏 Upgrade，对免费用户打开和 onboarding 相同的结账：选 Monthly 或 Annual → 浏览器付款 → 回到应用后变成 Pro。
- 已是 Pro 的用户不再看到 Upgrade，改为方案名和续费日。
- 付款失败或关闭浏览器时，留在免费方案，并给出可重试的状态，而不是停在 “Opening checkout…”。
- 同一 Google 账号在扩展里已经是 Pro 时，桌面端登录后直接是 Pro，不再要求第二笔付款。

### 5.3 退订（Unsubscribe）

- Settings → Account 增加 **Manage subscription**，打开 Paddle Customer Portal。用户在门户里取消自动续费。
- **下个计费周期结束时取消**是默认路径：取消后、到期前仍然是 Pro。界面写明 `Pro until <date>`，不要立刻收回。
- 到期后的 `subscription.canceled`（或等价的权益到期）再回到免费分钟。已用掉的免费分钟不恢复。
- **立即取消**只用于 14 天退款、测试单和风控。退款批准后，下次刷新状态即为免费。
- 门户取消成功回到应用时，刷新 `/v1/status`，把「将于某日结束」和「已经不是 Pro」区分开。

### 5.4 做完才算可以扩量

用同一套桌面安装包走通：

1. 免费用户从 Settings 订阅月付，侧栏变为 Pro。
2. 在门户选择周期末取消，当天仍是 Pro，并看到结束日期。
3. 用一笔 14 天退款或后台立即取消，桌面端回到免费额度。

未做完时，营销材料里不要写 “cancel anytime in the app”。可以写 14 天退款和邮件支持。
