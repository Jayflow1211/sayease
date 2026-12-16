# SayEase 审核期及 100 Paid Users 推进计划与核查清单

* **最近更新**：2026-12-05
* **当前版本**：`v1.1.4`（Extension ID：`jkbdnagkhjbifmlgkkanhandgcdakmfk`，已于 2026-12-05 提交 Chrome Web Store 审核，含新版 AI Polish 截图与 5 张商店主图）
* **线上后端**：Cloudflare Worker `sayease-api` 已部署至最新版（含 `/v1/rewrite`、Free 50 次/天上限、`max_tokens: 2048`）
* **目标里程碑**：完成种子验证与商业化收口，达成 **100 个 Paid Users**（MRR 约 `$700–$850`，跨过中银香港 `$500` 打款门槛）

---

## 一、原始推进计划摘要（待评估基准）

1. **审核等待期（3–5 天）4 件事**：
   * 修复官网 `sayease.pages.dev` 定价区 `mailto:` 断层，接入正式商店链接。
   * 录制 3 条 15–20 秒短视频 / GIF（AI Prompt 去语气词并点亮发送键、Gmail 英文回复自动分段、拖拽悬浮麦克风避开原网页按钮）。
   * 在 Cloudflare D1 准备 4 条漏斗监控 SQL（安装数 → >2 分钟 → >20 分钟触达付费墙 → 发起 Checkout / 完成付费）。
   * 提前写好首发文案库（Reddit、Show HN、Product Hunt、种子用户私信模板）。
2. **种子测试用户招募（20–30 人）**：
   * 中文圈（V2EX、即刻、小红书）快拿反馈与好评；英文圈（Reddit `r/ChatGPT`、`r/ClaudeAI`、`r/productivity`、`r/ADHD`、`r/RSI`）切入真实高付费人群。
   * 用 Paddle 限量早鸟码换反馈 + 商店评价，首周攒出 5–10 条带文字真实好评。
3. **冲刺 100 Paid Users 三阶段**：
   * **Phase 1（第 1–3 周）**：0 → 15 付费（约 300–500 安装），社区精准回复 + 短视频 + 1 对 1 跟进修 Bug + 攒 10 条好评。核心指标：>2 分钟激活率 40%+。
   * **Phase 2（第 4–6 周）**：15 → 50 付费（累计约 1,500 安装），带着 10+ 好评上 Product Hunt & Show HN + 提交 20+ 导航站 + 扒竞品差评优化商店页。核心指标：付费墙触达与转化率。
   * **Phase 3（第 2–4 个月）**：50 → 100 付费（累计约 3,000–4,000 安装），Chrome 商店 ASO + 多语言本地化 + 官网高意图 SEO 页 + `v1.1.4` 快捷键与好评引导弹窗。核心指标：自然安装 30–50/天。
   * 铁律：前 10 个陌生人付费之前绝不投广告。

---

## 二、对照当前代码库发现的 5 个关键缺口（需逐一讨论确认）

> 以下问题均基于对当前仓库 `site/`、`server/`、`chrome/` 的直接核查。

### 缺口 1：信任与合规硬伤（发 Reddit / Show HN 极易翻车）
* [x] **清理 `chrome/static/pricing.html` 中的假好评**：已移除 `Nicholas Cino` 假评价及其样式。
* [x] **统一退款周期文案**：已将 `chrome/static/pricing.html` 全部统一为 **14-day money-back guarantee**，与官网 `site/index.html` / `site/refunds.html` 一致。2026-12-15 起不再提供退款，现行文案改为取消订阅，已付周期结束前仍可使用。
* [x] **规避 Chrome 商店“利益交换好评”红线**：已在 `seed-launch-copy.md` 全部文案中严守规范（`EARLY20` 只换真实反馈，不绑好评）。

### 缺口 2：旧版 Lemon Squeezy 残留清理
* [x] **全量清理 Lemon Squeezy 残留代码与 UI**：已移除侧边栏 `Enter license key` 菜单与表单、前端 `activateLicense` / `license` 协议，以及服务端 `lemon.ts`、`/v1/license`、`/v1/webhooks/lemonsqueezy` 与旧环境变量（Paddle Customer Portal 与邮箱恢复暂不纳入本阶段计划）。

### 缺口 3：官网 `site/index.html` 转化结构需要重构（不仅是修 `mailto:`）
* [x] **首屏主 CTA 指向错误**：已将 `site/index.html`（及 `privacy/terms/refunds.html`）顶部与 Hero 主按钮改为 `Add to Chrome — Free` 直达商店页。
* [x] **缺少首屏视觉演示**：已在 Hero 下方新增 3 场景交互演示区（先展示 `site/assets/demo-*.png`，录制完 3 条 MP4 后切开关即可播放视频）。
* [x] **定价区按钮收口**：已将 3 个 `mailto:jxs1211@gmail.com` 按钮全部改为直达商店安装链接。

### 缺口 4：D1 漏斗监控缺少“发起 Checkout”与活跃统计口径对齐
* [x] **`POST /v1/checkout` 已补齐 D1 落库**：已在 `server/schema.sql` 新增 `checkout_events` 表，并在 `server/src/app.ts` 中对每次结账请求记录 `created` / `failed`（best-effort 写入，不阻塞正常结账）。
* [x] **4 条监控 SQL 已落盘**：写入 `server/funnel.sql`（含 `daily_usage` 覆盖 Free+Pro 的 DAU/留存口径），上线后直接跑 `cd server && npm run metrics` 即可查看。

### 缺口 5：峰值流量与运维兜底（发 PH / Show HN 前必须确认）
* [x] **Groq 账户层级与限流（2026-12-02，Worker 已部署）**：Developer 升级被 Groq 临时关闭，线上留在 **Free**。`whisper-large-v3-turbo` 上限是 **20 RPM / 2,000 RPD / 7,200 音频秒每小时 / 28,800 音频秒每天**。润色模型已改为 `openai/gpt-oss-20b`，转写 429 会重试一次。新 `GROQ_API_KEY` 已写入 Worker。
* [x] **Worker `502` / Paddle `401` 异步告警代码已就绪**（`server/src/alert.ts` + `server/src/app.ts`，支持飞书/Discord/Slack/通用 Webhook，带 60s 冷却防刷屏；只需 `npx wrangler secret put OPS_ALERT_WEBHOOK_URL` 后部署生效）。
* [x] **Paddle API Key 权限收窄与延长有效期（2026-12-02）**：已修改新 Key，待在 `v1.1.3` 上跑通一笔 `EARLY20` 生产测试单做端到端验真。

---

## 三、策略层面的校准建议

| 维度 | 原计划观点 | 校准建议 |
| :--- | :--- | :--- |
| **转化率与安装体量** | 2%–5% → 需要 2,000–5,000 安装 | 建议按 **1%–3% 做底线预算（3,500–8,000 安装）**。`$8.49/月` 属中高端定价，早期陌生人转化常落在 1%–2%，找到核心刚需场景后再拉升至 3%+。 |
| **中/英文圈定位** | 中文圈拿反馈好评，英文圈拿付费 | 切分目标：**中文圈**重点拿真机兼容 Bug、中英混说反馈、首批 5–10 条评价、外贸/跨境用户；**英文圈**重点打高付费人群（写邮件、重度 AI Prompt、ADHD、RSI）。 |
| **Reddit 投放节奏** | 直接去 `r/ChatGPT` / `r/ClaudeAI` 评论 | 上述大版块对推广极严，易删帖封号。建议先去允许自荐的 `r/SideProject`、`r/chrome_extensions` 试水视频与文案，再进痛点社区软植入。 |
| **PH / Show HN 时机** | 第 4–6 周上线 | **按“门槛”而非“周数”触发**：同时满足 ① 已有 5–10 个真实陌生人付费、② 已清假评价并补齐退订/恢复 Pro、③ Groq 并发兜底完成，再打一次性曝光红利。 |
| **`v1.1.4` 优先级** | 好评引导弹窗 + 快捷键 | **快捷键（`chrome.commands`）优先级远高于好评弹窗**。当前版本无全局快捷键，高频用户操作摩擦大；同时需根据反馈评估放宽 **60 秒单次录音上限**。 |
| **商店多语言 ASO** | 第 2–4 个月再做 | **可提前到 Phase 2 末期**。Whisper v3 turbo 多语言表现强，商店描述与截图本地化（西/日/德/中）研发成本几乎为零，非英语区竞争小。 |

---

## 四、修正后的执行优先级清单

### P0：审核等待期（3–5 天，过审前必须完成）
1. [x] **改造官网 `site/index.html`（代码已更新，待确认商店链接可访问/过审后同步发 Cloudflare Pages）**：全站（含 `privacy.html` / `terms.html` / `refunds.html`）主 CTA 改为指向正式商店链接 `https://chromewebstore.google.com/detail/jkbdnagkhjbifmlgkkanhandgcdakmfk`，清掉定价区 `mailto:`，新增首屏 3 场景交互演示区（已接入 3 张高清截图并预留 `.mp4` 一键切换开关）。
2. [ ] **录制 3 条 15–20 秒核心演示视频 / GIF**：已输出可直接开录的分镜脚本 [`demo-recording-script.md`](./demo-recording-script.md)，录完放入 `site/assets/` 并将 `ENABLE_DEMO_VIDEOS` 设为 `true` 即可上线。
3. [x] **后端观测与防翻车底座**（代码已完成并通过 43/43 单测，已部署 Worker 与 D1）：
   * [x] Checkout 漏斗落库（`checkout_events`）+ 4 条 D1 监控 SQL（`server/funnel.sql` + `server/scripts/metrics.mjs`，`npm run metrics` 已实测输出生产漏斗表）；
   * [x] Worker `502` / Paddle `401` 异步告警（`OPS_ALERT_WEBHOOK_URL`，支持飞书/Slack/Discord）；
   * [x] 已执行 `npm run db:remote` 与 `npm run deploy`。`EARLY20` 使用次数为 20，只免月付的第一笔。
   * [x] Groq 维持 Free；润色模型已切到 `openai/gpt-oss-20b` 并完成 `npm run deploy`。
   * [x] Paddle API Key 已收窄权限并延长有效期，已通过 `EARLY20` 生产测试单验通（`npm run metrics` 已记录 `monthly` 结账与转 Pro）。

### P1：过审即发（启动首批 20–30 名种子用户）
4. [x] **起草中/英双语种子招募文案**：已落盘 [`seed-launch-copy.md`](./seed-launch-copy.md)（含 V2EX / 即刻 / 小红书 / Reddit / X / Day-3 回访模板 + 合规口径 + 首周错峰投放表）。
5. [x] **收口 `v1.1.3` Git 提交与线上版本对齐**：已提交并推送到 `origin/main`（`8870b15`），随时可切 `v1.1.4` 迭代分支。

### P2：`v1.1.4` → `v1.1.5` 商业化与留存收口（发 PH / Show HN 前必须完成）
6. [x] 删掉 `pricing.html` 假好评，统一退款文案为 14 天（`chrome/static/pricing.html`、`pricing.css`）。
7. [x] 新增 `✦` 听写后一键精修亮点（`Proofread` / `Email` / `Shorter` + `My Style` 占位与逻辑入口；划词末尾右下角锚定 + hover 慢速顺时针旋转 + 下方防遮挡菜单 + 10s/5s `↩` 一键撤销；后端 `POST /v1/rewrite` 含 Free 50/天、IP 100/天、Pro 200/天限流；`v1.1.4` 已打包并提交 Chrome Web Store 审核，新商店截图 `03-sayease-polish.png` 已替换重叠的标点图）。
8. [x] **清理旧版 Lemon Squeezy 残留**：全量移除侧边栏 `Enter license key` 入口/表单、前端 `license` 协议，以及服务端 `lemon.ts`、`/v1/license`、`/v1/webhooks/lemonsqueezy` 与 `wrangler.toml` 旧变量。
9. [x] **v1.1.5 核心 — 全局快捷键录音**：对齐 Typeless / Arion 主流交互，支持单按 **`Right Alt`（macOS 为 `Right Option`）** 在任意网页聚焦输入框与侧边栏直接开关听写（组合键防误触、录音中 `Esc` 取消），并保留 `chrome.commands` 自定义入口与一键跳转 `chrome://extensions/shortcuts`。
10. [x] **v1.1.5 核心 — 商店标题 ASO + `_locales` 多语言**：`manifest.json` 升至 `1.1.5` 并接入 `__MSG_extName__` / `__MSG_extDescription__`，新增 `en` / `zh_CN` / `ja` / `es` / `de` 五语 `_locales/*/messages.json`。
11. [ ] **商店转化加分（零代码，人工执行）**：用 `chrome/store/sayease-demo-1080p.mp4` + `youtube-thumbnail-1280x720.png` 叠加 36 秒 Wispr Flow 范式真人配音（口播表见 `demo-recording-script.md` 第六节）上传 YouTube 挂进商店第 1 展示位 + 攒出首批好评后申请 Chrome 精选徽章（Featured Badge）。
12. [x] **放宽单次录音限制至 3 分钟 + 合规温和好评引导**：`MAX_RECORDING_MS` 放宽至 `180_000 ms`（3 分钟）、服务端 `MAX_AUDIO_BYTES` 放宽至 `4.5 MB`、超时调优至 `45s / 55s`；侧边栏新增合规温和好评卡片（累计成功完成 5 次听写或 3 次 AI 润色后出现，支持一键直达商店评价页或永久关闭）。

### P3：后续差异化储备（v1.2+，先记下暂不实现）
13. [ ] **可优化片段主动高亮感知（无下划线设计）**：
    * **场景与心理链路**：听写生成文字后、用户尚未点击 `✦` 之前，主动把可能存在同音错字、语病或啰嗦表达的片段标出，让用户一眼感知“这里可以修”，自然引导下一步点击 `✦` 润色。
    * **视觉规范**：采用类似鼠标选中的**品牌青色半透明底色高亮**（`rgba(20, 156, 154, 0.22)`，Shadow DOM 零侵入渲染），**绝不使用下划线**，避免与 Grammarly 的红/黄/绿下划线视觉冲突。
    * **工程要点（省额度）**：后续实现时直接复用转写后的单次 LLM 后处理，让模型同步返回需关注片段列表（0 新增 API 调用），避免额外消耗 Groq 额度。
14. [ ] **`My Style` 自定义个人风格（内部实现已保留，前端暂隐藏）**：前后端底层能力已就绪，待后续设计好无打断内联配置体验后再对外露出。
15. [x] **Personal Dictionary（个人词库 / 专有名词 / 口头禅）**：直接作为 `✦` 菜单第 4 项（不离开当前页面与上下文）；选中短词/短语点击即时保存并在右侧亮起 `Saved` 徽章，再次点击或重新划选已存词汇点击即可 `Unsave`；同时支持在侧边栏集中管理，并直通 Whisper `prompt` 热词与全部润色模式。
15. [ ] **扩展编辑器兼容（Notion / Google Docs）**：短期在侧边栏给出明确引导，中长期调研兼容方案。

---

## 五、对标竞品 Voicy（10,000 用户 · Featured · 4.6★）差距核查表

| 维度 | Voicy 现状 | SayEase 现状 | 状态 | 归属阶段 |
| :--- | :--- | :--- | :---: | :--- |
| **零门槛试用** | 通常需登录账号 | 免注册 30 分钟免费听写 + 50 次/天免费润色 | [x] 已领先 | v1.1.4 |
| **划词 AI 润色 & 撤销** | 表单式改写入口 | 划词右下角 `✦` + 慢转 hover + 防遮挡菜单 + `↩` 撤销 | [x] 已领先 | v1.1.4 |
| **拖拽防遮挡** | 固定位置 | 自由拖拽并按输入框记忆位置 | [x] 已领先 | v1.1.3 |
| **5 张高转化商店截图** | 5 张场景图 | 已更新 `01`–`05`（含 `03-sayease-polish.png`） | [x] 已完成 | v1.1.4 |
| **清理旧 Lemon Squeezy 残留** | — | 前后端已彻底移除 Lemon license 入口与旧路由 | [x] 已完成 | v1.1.5 |
| **全局快捷键录音** | `Hold Ctrl + Space`（单独一张主图） | 已支持 `Right Alt` / `Right Option` 单按开关 + `Esc` 取消 + 侧边栏自定义 | [x] 已完成 | v1.1.5 |
| **商店标题 ASO & 多语言** | `Voicy - 语音转文字、语音输入`（含 `_locales`） | 已上线 5 语 `_locales`（英/中/日/西/德）高意图 ASO 标题与描述 | [x] 已完成 | v1.1.5 |
| **商店第 1 位介绍视频** | YouTube Demo 视频（占第 1 槽） | 尚未挂 YouTube 演示视频 | [ ] 未完成 | 审核期即可做 |
| **单次录音时长** | 支持长段口述 | 已放宽至 **3 分钟（180s）**，服务端音频上限同步放宽至 4.5 MB | [x] 已完成 | v1.1.5 |
| **个人词库（Personal Dictionary）** | — | 已上线原位保存/取消保存（`✦` 菜单直接显示 `Saved` / unsave，不跳页）+ 语音热词直通 | [x] 已完成 | v1.1.5 |
| **自定义风格（My Style）** | 支持自定义 AI 指令 | 底层实现已保留，前端暂隐藏避免打断上下文 | [ ] 待露出 | v1.2 |
| **官方域名认证 & 精选徽章** | `usevoicy.com` + Featured 徽章 | 待 Search Console 绑定 `sayease.work` 并自荐 | [ ] 未完成 | 公开后 |
| **好评积累** | 4.6★（103 评分） | 侧边栏合规温和好评引导已上线（5 次听写 / 3 次润色触发），待自然积累 | [x] 引导就绪 | v1.1.5 |
