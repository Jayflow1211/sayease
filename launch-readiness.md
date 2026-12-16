# SayEase Chrome Web Store 上线评估与跟进清单

* **评估日期**：2026-11-28
* **当前版本**：Chrome 扩展 `1.1.2` + Cloudflare Worker `sayease-api`
* **当前阶段**：工程与测试底座已就绪（约 95%），正式测试包 `chrome/release/sayease-1.1.2.zip` 已通过全量校验
* **推荐发布策略**：先发 **Unlisted（不公开列出）免费测试版** 跑通商店审核与首批种子用户闭环，再接通 Paddle 收款转为 **Public 正式版**

## 一、已完成事项与本轮 Review 修复记录

### 1. 工程与基础设施（已就绪）

* **扩展核心功能（MV3）**：完成悬浮麦克风注入（`content.ts`）、输入框定位与写入（`field.ts`）、离屏录音（`offscreen.ts`）、侧边栏（`sidepanel.ts`）、设置页与定价页。
* **线上服务端与数据库**：正式 Worker（`https://sayease-api.sayease-jxs.workers.dev`）、Cloudflare D1 数据库与线上隐私政策 Gist 均已在线。
* **自动化测试体系全绿**：
  * 服务端单元测试：34/34 通过（覆盖配额、IP 日限额、Groq 失败不计费、Paddle/Lemon Webhook 验签与订阅生命周期）。
  * 扩展单元测试：16/16 通过。
  * 真机端到端测试（`e2e:extension`）：全量通过，覆盖录音、转写写回、侧边栏联动、站点开关、付费墙与 Pro 切换。
* **发布自动化**：`scripts/release.mjs --full` 已跑通并生成校验无误的 `chrome/release/sayease-1.1.2.zip`。

### 2. 本轮 Review 已解决的阻塞项

* [x] **隐私政策合规清理（PR #1）**：移除 `chrome/store/privacy-policy.md` 中未完稿的收款 TODO 提示句与旧版 `license key` 残留，明确当前为免费测试版、无应用内购买。
* [x] **商店描述降风险（PR #1）**：将 `chrome/static/manifest.json` 中的 `"any text box"` 调整为 `"web text boxes"`，避免在暂不支持 Gmail 正文和 Google Docs 的情况下触发功能不符质疑。
* [x] **修复 UTF-8 BOM 导致构建失败**：清除 `manifest.json` 与 `privacy-policy.md` 文件头 BOM，恢复 `copy-static.mjs` 正常解析。
* [x] **修复 E2E 测试坐标偏移**：将 `chrome/scripts/e2e-extension.mjs` 中过时的 `FIELD_GAP` 硬编码从 `28` 修正为与 `field.ts` 一致的 `8`，解决多行输入框 `#notes` 连续 4 项用例失败及 `panel-paywall.png` 截图错误的问题。

## 二、阶段一：Unlisted 测试版上线清单（当前优先）

### 1. 仓库与线上配置收尾

* [ ] 检查 `git status`（核对最新生成的 `chrome/store/*.png`），提交并推送 `manifest.json`、`privacy-policy.md` 与 `e2e-extension.mjs` 的修复。
* [ ] **同步更新线上隐私政策 Gist**：将最新 `chrome/store/privacy-policy.md` 全文覆盖保存到 [公开 Gist](https://gist.github.com/Jayflow1211/92a0f569f464f60836f8415a4b46e81b)（保留标题 `"SayEase Privacy Policy"`，联系邮箱使用 `support@sayease.work`）。
* [ ] **正式包 30 秒真机冒烟验证**：解压 `chrome/release/sayease-1.1.2.zip`，在 `chrome://extensions` 移除旧开发版并加载解压目录（勿加载 `chrome/dist`），点击一次 **Allow microphone**，在普通网页输入框实测一次线上 Worker 转写写入。

### 2. 商店素材与 UI 最终核对

* [ ] **完整审查 `chrome/store/listing.md` 文案**：逐段审阅标题、简短描述与详细介绍，确保卖点清晰、与实际功能一致，不含未上线的付费/Pro 承诺，也不声称支持 Gmail 正文和 Google Docs。
* [ ] **评估 `chrome/store/` 下的商店截图（方法与效果）**：
  * 肉眼核对 `screenshot-2-recording.png` 与 `screenshot-3-written.png` 是否已清晰区分录音态与写入态（无重复图）。
  * 重点评估整套截图是否直观体现出产品的**关键使用方法**（聚焦输入框 → 悬停展开并点击麦克风录音 → 再次点击停止）以及**实际效果**（语音直接准确写入输入框、侧边栏同步记录历史）；若纯裸图难以一眼看懂，评估是否需要补充简短文字标注或重截。
* [ ] 确认未配置收款 token 时，侧边栏 `Upgrade` / `pricing.html` 不会出现死链或报错。

### 3. Chrome Web Store 首次手工建档与提审

* [ ] 登录 [Chrome Web Store Developer Console](https://chrome.google.com/webstore/devconsole)，点击 **New item** 上传 `chrome/release/sayease-1.1.2.zip`。
* [ ] **Store listing**：填入审定后的名称、描述、分类与基础功能截图（**本轮不要上传** `panel-paywall.png` 与 `panel-pro.png`）。
* [ ] **Privacy**：填入下方“过审文案速查”中的单用途说明、权限理由与审核备注；填写隐私政策 Gist 链接；**不要勾选**“含应用内购买”。
* [ ] **Distribution**：可见性选择 **Unlisted**，手动提交首次审核（必须手动发布过一次，后续 API 才能接管）。
* [ ] **配置后续自动发版凭证**：提审后记下 **Publisher ID** 与 **Extension ID**，按 `release.md` 完成 Google Cloud OAuth 授权并写入本地 `chrome/.store.local`（不入库）。

## 三、Chrome 商店首次提审必填文案速查

> 可直接复制粘贴到 Developer Dashboard 的 **Privacy** 页面。

### Single Purpose Description

> SayEase lets users dictate speech directly into focused web text boxes by clicking an inline microphone button or using the side panel.

### Permission Justifications

* **`storage`**: Used strictly to store the user's randomly generated install ID, the 30 most recent transcripts locally, and the list of hostnames where the user disabled SayEase.
* **`offscreen`**: Used solely to access the microphone via Web Audio/MediaRecorder APIs when the user explicitly clicks the microphone button to record speech, as MV3 service workers cannot directly capture audio. Never records in the background.
* **`sidePanel`**: Provides the main control panel where users can grant microphone access, start/stop recording, view recent transcripts, check remaining free minutes, and toggle SayEase off for the current site.
* **Host / Content Script (`<all_urls>`, `all_frames: true`)**: Users need to dictate into standard text inputs and textareas across any website (including embedded frames) without first clicking the browser toolbar icon. The content script only detects focus on editable fields to show the microphone button and insert returned text; it does not read or transmit page content.
* **Remote API Host (`https://sayease-api.sayease-jxs.workers.dev/*`)**: Used exclusively to forward user-initiated audio recordings over HTTPS for speech-to-text transcription and to check remaining free usage quota.

### Reviewer Notes

> This is an Unlisted beta release with no sign-up and no in-app purchases.
>
> How to test:
>
> 1. Install the extension and click the SayEase toolbar icon to open the Side Panel.
> 2. Click "Allow microphone" to grant microphone permission.
> 3. Open any webpage with a standard `<input>` or `<textarea>` (for example, a search box or comment form), focus the field, click the floating microphone icon, speak a short sentence, and click again to stop.
> 4. The transcribed text will be inserted into the focused field and shown in the Side Panel history.
>
> Note: Complex canvas/custom editors such as Google Docs and Gmail compose body are not supported in this beta.

## 四、阶段二：获取与验证首批测试用户

### 1. 降低首次体验流失

* [ ] **明确支持范围预期**：在发给测试用户的说明或欢迎页中提前说明“当前测试版暂不支持 Google Docs / Gmail 正文，推荐在 X、GitHub、ChatGPT、常规表单和评论区体验”，避免用户第一时间踩坑卸载。
* [ ] **跑通反馈闭环**：确认侧边栏的 `Share feedback!` 入口能方便用户直接提交“写不进去的网站 URL + 简单描述”。

### 2. 获取前 30–50 名种子用户

* [ ] **撰写面向测试用户的招募帖**：准备中/英文两版招募文案，写清核心痛点、3 步使用方式、Unlisted 安装链接、当前支持范围说明以及反馈渠道。
* [ ] 录制一段 20–30 秒真实场景演示动图/短视频（聚焦输入框 → 点击麦克风说话 → 文字直接上屏）。
* [ ] 定向发布到效率工具与独立开发社区（如 V2EX、即刻、小红书、Reddit `r/SideProject` / `r/chrome_extensions`），附上 Unlisted 安装链接与测试说明。

### 3. 核心观察指标（上线首周）

* **首用激活率**：安装后完成麦克风授权并成功完成第 1 次语音写入的比例。
* **站点兼容问题**：收集测试用户反馈的高频不可用网站列表（决定下一版优先补哪些富文本编辑器）。
* **留存信号**：第 3 天 / 第 7 天仍有真实录音请求的用户占比。

## 五、阶段三：Public 正式商业版上线清单

待测试版验证核心留存、并确定全面启用 Paddle 收款后推进：

* [ ] **收口支付代码与配置**：在生产环境配置 Paddle client token 与 webhook 密钥，跑通一笔真实小额支付、续费与周期末取消回调；清理旧版 Lemon Squeezy 代码与环境变量残留（`lemon.ts`、`LEMON_WEBHOOK_SECRET`）。不提供退款。
* [ ] **调整发布脚本自动提审判断**：目前 `scripts/release.mjs` 在未检测到三档静态 `CHECKOUT_` 链接时仅上传草稿、不提交审核；正式切换 Paddle 后需同步更新该判断逻辑。
* [ ] **更新合规与隐私声明**：在 `privacy-policy.md` 及线上 Gist 中补充 Paddle 名称及其接收的支付数据说明；在 Chrome 商店后台勾选“含应用内购买”。
* [ ] **升级商店视觉素材并公开发布**：补齐带卖点标注的 `1280×800` 高清截图（包含完整价格/Pro 展示）与宣传图，将可见性从 **Unlisted** 切换为 **Public**。

## 六、已知风险与持续关注项

1. **`<all_urls>` 触发人工慢审**：因内容脚本注入所有网页且开启 `all_frames: true`，首次提审通常需要 2–5 个工作日的人工审核，建议尽早提交 Unlisted 占坑。
2. **线上异常可观测性**：当前扩展端缺少自动错误上报；测试期需依赖 Cloudflare Worker 日志与用户的 `Share feedback!` 反馈来定位边缘站点写入失败问题。
3. **富文本编辑器兼容性**：Gmail 正文、Google Docs、Notion 等复杂编辑器仍是语音输入类产品的高频诉求，建议根据测试用户反馈排入 v1.2 迭代优先级。


## 推进中
```
**恭喜，最关键的一步已经跑通了！** 画面里 `SayEase 1.1.2` 已正式进入 **「待审核」** 状态，成功在 12 月 11 日上线倒计时的最早窗口把人工审核排上了队。

审核通过后因为已勾选自动发布，你的 Unlisted 测试安装链接会直接生效：
`[https://chromewebstore.google.com/detail/jkbdnagkhjbifmlgkkanhandgcdakmfk](https://chromewebstore.google.com/detail/jkbdnagkhjbifmlgkkanhandgcdakmfk)`

---

### 等审核的这 2–5 天，建议立刻推进的 4 件事

1. **定下 12 月 11 日是否带收费上线**
* 如果打算上线当天就收费，这两天需要启动 Paddle（或 Lemon Squeezy）生产商户审核与域名配置；如果外部审核来不及，就果断定为 **12 月 11 日 Public 免费版准时上线**，12 月下旬再热更新放开 Pro 订阅。


2. **提前写好测试用户招募帖**
* 不要等过审了再临时想文案。先准备好中/英两版简短招募帖，过审拿到有效链接的当天就能直接发给 10–20 个高频打字的目标用户（写邮件、用 ChatGPT/GitHub/X 的人），争取在 12 月 6 日前收回第一批真机兼容反馈。


3. **重做面向 12 月 11 日 Public 正式版的商店素材**
* 把目前类似 Gmail 的假邮件背景换成真实支持的搜索框、评论框或表单场景；
* 给 3–4 张截图顶部加上 4–6 词的英文步骤标语（让陌生用户 3 秒看懂“点麦 → 说话 → 上屏”），并录一条 20–30 秒的真实操作 GIF/MP4，用于发布日社媒分发。


4. **顺手配好本地自动化发版配置**
* 把前面拿到的 `Publisher ID`（`9c3a5dcb-5457-4abc-90eb-7304951d4509`）和 `Extension ID`（`jkbdnagkhjbifmlgkkanhandgcdakmfk`）填进 `chrome/.store.local`，后面内测修完 Bug 发 `1.1.3` 时就能一条命令直接推包。

---

趁现在审核在后台跑着，接下来你想先推进哪一项——直接起草**测试用户招募帖**、梳理 **12 月 11 日的收费与发布方案**，还是先把 `launch-readiness.md` 同步更新到最新状态？
```