# SayEase 种子用户招募与首发文案库（中 / 英双语）

* **适用版本**：`v1.1.3`（过审发布后立刻可用）
* **正式安装链接**：`https://chromewebstore.google.com/detail/jkbdnagkhjbifmlgkkanhandgcdakmfk`
* **官网链接**：`https://sayease.pages.dev`
* **早鸟测试码**：`EARLY20`（Paddle 限量 20 份，**仅限 Pro Monthly 首月 100% 减免**）
* **反馈邮箱**：`support@sayease.work`

> **合规红线（Chrome Web Store 政策）**
> * **严禁**把 `EARLY20` 与“留五星好评”绑定（禁止 Incentivized Reviews）。
> * 统一口径：**早鸟码只用来换 1 条真实吐槽 / Bug / 不支持网站反馈**；如果对方真心觉得好用，可以无条件顺手提一句“欢迎在商店留真实体验”。
> * **流量错峰提醒（Groq 免费层 20 RPM 上限）**：不要同一小时全平台齐发！按文末 **Day 1–Day 7 错峰节奏** 分批投放，既保护转写稳定性，也能用前一批反馈修完痛点再接下一波流量。

---

## 一、中文社区（重点拿真机兼容反馈、中英混说体验、外贸/职场用户）

### 1. V2EX — `分享创造` 节点

**标题（二选一）：**
* 备选 A：`做了一个免注册、不遮挡按钮的 Chrome 语音听写插件 SayEase，支持 ChatGPT / Claude / Gmail，送 20 份首月 Pro 换真实吐槽`
* 备选 B：`嫌桌面端语音工具太重、老插件老挡输入框按钮，自己写了个轻量 Chrome 听写扩展 SayEase（含 30 分钟免费试用）`

**正文：**
```markdown
做了一个轻量 Chrome 语音听写扩展 **SayEase**，主要解决自己每天在 ChatGPT / Claude 里写长 Prompt、在 Gmail 里回英文邮件打字太累的问题。

之前试过几个同类方案，有两个痛点一直不爽：
1. 桌面端语音软件要下几个 G 的本地模型，或者必须注册账号、配 API Key；
2. 不少浏览器听写插件的麦克风按钮死死钉在输入框旁边，经常把 ChatGPT / Gemini 原生的 `+` 号或工具栏挡住。

所以自己撸了个纯浏览器端的方案，目前刚过 Chrome 商店审核：
- **免注册即用**：装完直接送 30 分钟，不需要登录、不需要自己配 Key，Windows / Mac / Chromebook 通用。
- **自动去语气词 + 标点 + 分段**：底层用 Whisper + 轻量后处理，口语里的 `um / uh / 呃` 会自动清理，中文全角标点、长邮件自动分段，写入 ChatGPT / Claude / Gemini 后会自动激活发送按钮。
- **可拖拽悬浮麦克风**：输入框旁默认是一个小绿点，悬停展开麦克风；如果挡住原网页按钮，直接拖到旁边任意位置就行。
- **隐私**：只在点击录音时上传转写，服务端不存音频也不存转写文本，历史记录只留本地 `chrome.storage.local`。

**目前已知限制（先说清楚免得踩坑）：**
- 单次录音上限 60 秒；
- Google Docs、Notion 这类复杂 Canvas / 自定义富文本编辑器暂未适配（Gmail 正文、ChatGPT、Claude、Gemini 和常规表单/评论区可用）；
- 个人独立开发，目前还在收集边界网站兼容性。

**安装与 15 秒演示：**
- Chrome 商店：https://chromewebstore.google.com/detail/jkbdnagkhjbifmlgkkanhandgcdakmfk
- 官网：https://sayease.pages.dev
（配图/GIF：优先贴 15 秒 ChatGPT 口述 Prompt 或拖拽麦克风的 GIF）

**送 20 份首月 Pro 换真实反馈：**
如果你每天也要写大量 Prompt 或邮件，装完免费 30 分钟不够用，可以在插件侧边栏点 Upgrade → 选 **Pro Monthly** → 结账时输入早鸟码 **`EARLY20`**（前 20 位首月 $0 免费体验，随时可取消）。

唯一请求：用 2–3 天后，麻烦在评论区或发邮件到 `support@sayease.work` 告诉我 **1 个最让你不爽的地方**，或者哪个常用网站写不进去，下一版优先修。
```

---

### 2. 即刻 — `独立开发` / `AI 工具` 圈子

**配素材**：直接发 18 秒录屏视频（场景 A：ChatGPT 口述 Prompt 去语气词 + 点亮发送键）。

**正文：**
```text
花了几周业余时间，把自用的 Chrome 语音听写插件「SayEase」打磨到正式上架了。

最初只是写长 Prompt 和英文邮件打字太慢，但又不想装几个 G 的本地模型，也不想被老插件遮挡输入框按钮。

现在的体验尽量做到了极简：
1. 装完免注册直接用 30 分钟（Windows / Mac / Chromebook 都行）
2. 聚焦 Gmail / ChatGPT / Claude / Gemini 输入框 → 点一下麦克风说话 → 再点停止
3. 自动去「呃/um」、补全标点并分段，直接写入光标位置
4. 悬浮麦支持自由拖拽，不会挡住原网页的 `+` 号和工具栏
5. 不存音频，转写完即弃

刚过 Chrome 商店审核，想找 20 位每天高频打字/写 Prompt 的朋友深度测一测：
装完如果免费 30 分钟不够用，侧边栏 Upgrade 选月付填 `EARLY20` 可以免费用首月（限量 20 份）。

求大家使劲挑刺——哪个网站写不进去、中英混说哪句翻车了，直接评论区丢给我，我一版一版修。

商店链接放评论区 👇
```
*（评论区首评放 Chrome 商店链接 + 官网链接，避免主帖限流。）*

---

### 3. 小红书 — 职场 / 外贸写邮件 / 留学生 / AI 提效

**封面图**：用 `demo-gmail.png` 或录屏前 3 秒清晰定格，加一行大字标题：`别再手敲英文邮件和 Prompt 了，开口说 20 秒自动分段`。

**标题（二选一）：**
* `每天回几十封英文邮件打字手疼？这个 Chrome 插件张嘴说就行`
* `写 ChatGPT Prompt 别再狂敲键盘了！15 秒口述自动去废话加标点`

**正文：**
```text
做外贸、写周报、或者天天跟 ChatGPT / Claude 对话的朋友，打字真的太耗时间了……

最近自己做了一个极轻量的 Chrome 语音听写插件 **SayEase**，不用下载几个 G 的软件，也不用注册账号，装上浏览器就能直接说：

✅ **说英文/中文/中英混说都行**：自动去掉「呃、um、uh」这些口头废话
✅ **自动加标点 + 自动分段**：Gmail 里口述一封 20 秒的英文回复，称呼、正文、落款直接排好版，点 Send 就能发
✅ **AI 对话神器**：ChatGPT / Claude / Gemini 输入框直接说长 Prompt，写完自动点亮发送键
✅ **不挡原网页按钮**：麦克风图标可以随便拖动，再也不怕挡住网页原本的按钮
✅ **保护隐私**：音频转写完立刻丢弃，不保存你的录音

装完自带 **30 分钟免费体验**（免登录）。
刚上线想招 20 位经常写邮件/用 AI 的同学帮忙测测兼容性和准确度，如果免费时长用完还想继续测，可以私我或在侧边栏月付用限量码 `EARLY20` 免费领首月，只求用完告诉我哪里不好用～

搜 Chrome 应用商店「SayEase」就能看到（具体链接可看主页/置顶评论）。

#AI效率工具 #外贸日常 #职场提效 #Chrome插件 #ChatGPT #独立开发
```

---

## 二、英文社区（核心高付费人群：AI 重度用户、邮件、ADHD、RSI）

### 4. Reddit — `r/chrome_extensions` & `r/SideProject`（允许自荐的首发试水帖）

**Title（二选一）：**
* Option A: `I built a lightweight Chrome dictation extension for Gmail, ChatGPT & Claude — draggable mic, auto-punctuation, 30 free min with no sign-up`
* Option B: `Got tired of dictation widgets blocking buttons in ChatGPT & Gmail, so I built a draggable one (SayEase)`

**Body：**
```markdown
Hey everyone,

I spend most of my day writing long prompts in ChatGPT/Claude and replying to emails in Gmail, and I got tired of two things with existing dictation tools:
1. Heavy desktop apps that require multi-GB local model downloads or mandatory sign-ups just to try them.
2. Browser extensions whose floating mic button sits right on top of the site's native `+` / attachment / toolbar buttons.

So I built **SayEase**, a lightweight Chrome extension that just passed Chrome Web Store review.

**What it does:**
- **Zero-friction start:** Install and get 30 free minutes immediately — no account, no API key, works on Windows, Mac, and Chromebooks.
- **Clean output, not raw speech dumps:** Uses Whisper + lightweight post-processing to strip verbal fillers (`um`, `uh`), add natural punctuation, and break longer emails into clean paragraphs. In ChatGPT/Claude/Gemini, it also activates the Send button automatically after inserting text.
- **Draggable mic widget:** Hover the small green dot next to a text field to reveal the mic, or drag it anywhere around the box so it never blocks native buttons.
- **Privacy-first:** Audio is only sent while you explicitly record, transcribed in real time, and discarded immediately. No audio stored on the server, no analytics, no ads.

**Current honest limitations:**
- Max 60 seconds per recording.
- Complex canvas/custom editors like Google Docs and Notion are not supported yet (Gmail compose, ChatGPT, Claude, Gemini, and standard web inputs work).
- No global keyboard shortcut yet (top of my list for v1.1.4).

**Links:**
- Chrome Web Store: https://chromewebstore.google.com/detail/jkbdnagkhjbifmlgkkanhandgcdakmfk
- Website: https://sayease.pages.dev

*(Attach 15–18s video/GIF of ChatGPT prompt dictation or dragging the mic widget)*

**Looking for 20 early testers:**
If you dictate daily and run past the 30 free minutes, I created a 20-use code **`EARLY20`** for a free first month on the Pro Monthly plan (via the Side Panel → Upgrade). The only thing I'd love in return is **1 honest piece of feedback** — what annoyed you, which website broke, or what's missing before you'd ever pay for it.
```

---

### 5. Reddit 高痛点社区评论区回复模板（`r/ChatGPT`、`r/ClaudeAI`、`r/productivity`、`r/ADHD`、`r/RSI`）

> **使用铁律**：只在过去 30 天内有人**主动问**“有没有轻量浏览器语音输入 / 打 Prompt 太累 / Voice In 或 Wispr Flow 太贵太重 / 手腕 RSI 打字痛”的帖子下回复，**绝不直接发硬广主帖**。

**模板 A（针对抱怨打 Prompt 太累 / 想找轻量浏览器听写）：**
```text
I ran into the exact same friction dictating long prompts into ChatGPT/Claude — desktop apps felt too heavy and browser mic buttons kept covering the native UI.

I actually built a small Chrome extension for this called SayEase (works right inside ChatGPT, Claude, Gemini, and Gmail). It strips out "um/uh", adds punctuation/paragraph breaks, and lets you drag the floating mic out of the way. No sign-up needed — gives 30 free minutes out of the box if you want to test whether browser dictation fits your workflow: https://chromewebstore.google.com/detail/jkbdnagkhjbifmlgkkanhandgcdakmfk

(Full disclosure: I'm the solo dev — still adding keyboard shortcuts and Notion/Docs support, so happy to hear if any site you use doesn't work.)
```

**模板 B（针对 `r/RSI` / `r/ADHD` 抱怨手腕痛或打字跟不上脑子）：**
```text
If most of your writing happens in Chrome (Gmail, AI chats, web forms), a lightweight browser dictation extension might save your wrists without needing a heavy desktop install.

Full disclosure, I built one called SayEase specifically for tap-to-start / tap-to-stop dictation (no holding keys down, long pauses don't cut you off) with auto-punctuation and filler removal. You get 30 free minutes with no account required, and I also offer a lasting 20% accessibility/disability discount on paid plans if it ends up helping your daily workflow. Happy to share a free first-month test code if you want to try it for a week and tell me what's missing for RSI/ADHD workflows.
```

---

### 6. X (Twitter) 首发短推（配 18 秒视频）

```text
Typing long prompts in ChatGPT and replies in Gmail was slowing me down.

So I built SayEase — a lightweight Chrome voice dictation extension:
• Tap mic → speak naturally → clean punctuated text (no "um/uh")
• Auto-activates Send in ChatGPT, Claude & Gemini
• Draggable widget that never blocks site buttons
• 30 free mins, zero sign-up, zero stored audio

Just went live on the Chrome Web Store 👇
https://chromewebstore.google.com/detail/jkbdnagkhjbifmlgkkanhandgcdakmfk

First 20 testers can use code EARLY20 for a free month of Pro Monthly in exchange for 1 honest bug/UX critique.
```

---

## 三、1 对 1 种子用户跟进模板（真正决定 100 付费用户的对话）

### 安装后第 3 天回访（中文）
```text
嗨！感谢前几天帮忙试用 SayEase～
方便花 30 秒告诉我 2 个问题吗？
1. 你主要是在哪个网站用它？（比如 ChatGPT、Gmail 还是其他）
2. 有没有哪一刻让你觉得卡顿、写不进去、或者想吐槽的地方？（比如需要快捷键、60 秒太短之类的）

你的反馈我都会直接排进下一版 v1.1.4，非常感谢！
```

### Day-3 Follow-up (English)
```text
Hey! Thanks again for trying out SayEase a few days ago.
Quick 30-second question if you have a moment:
1. Which site did you end up using it on most (Gmail, ChatGPT/Claude, or somewhere else)?
2. What was the #1 friction point or missing feature that kept you from using it every day (e.g. keyboard shortcut, 60s limit, a specific website)?

Your answer directly shapes what I ship in v1.1.4 this week — really appreciate it!
```

---

## 四、上线首周错峰投放节奏（兼顾 Groq 20 RPM 上限与快速迭代）

| 天数 | 投放渠道 | 当天目标 | 睡前检查 |
| :--- | :--- | :--- | :--- |
| **Day 1**（过审发布当天） | 同步发布新版 `site/` 到 Cloudflare Pages；发 **V2EX 分享创造** + **即刻** | 拿首批 10–20 个安装，验证真实用户全链路（录音、润色、兼容） | 跑 `npm run metrics`，盯激活率与是否有异常日志 |
| **Day 2** | 1 对 1 回复 V2EX / 即刻评论，记录不可用网站和槽点 | 确认 Groq 20 RPM 无 429 报错，收集首批真实问题 | 复查 `metrics` 中的 `active_over_2m` 与 `dau_installs` |
| **Day 3** | 发 **小红书**（外贸/AI 效率视频）+ **X 首发帖** | 验证 Gmail / Prompt 哪一类视频点击更高 | 统计 `EARLY20` 核销数 |
| **Day 4** | 发 **Reddit `r/chrome_extensions`**（带 15–18s 录屏） | 测试英文圈对“拖拽麦克风 + 免注册”的反馈 | 汇总前 4 天反馈，冻结 `v1.1.4` 需求 |
| **Day 5–6** | 发 **Reddit `r/SideProject`** + 在 `r/ChatGPT` / `r/ADHD` / `r/RSI` 精准回复 5–8 条旧帖 | 拿到第一批英文高频使用者与真实付费转化信号 | 回访 Day 1–3 种子用户 |
| **Day 7** | 复盘漏斗数据（`npm run metrics`） | 明确核心付费场景，提审 `v1.1.4`（清假评价、14 天退款、Customer Portal/恢复 Pro、快捷键） | 评估是否具备打 Product Hunt / Show HN 的前置门槛 |
