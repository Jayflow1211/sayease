# SayEase 核心演示短视频 / GIF 录制分镜脚本

* **用途**：官网 `sayease.pages.dev` 首屏演示、Reddit / X / 即刻 / V2EX / Product Hunt 首发素材
* **输出目标路径**（放到 `site/assets/` 后，把 `site/index.html` 中 `ENABLE_DEMO_VIDEOS` 改为 `true` 即可自动生效）：
  * `site/assets/demo-ai-prompt.mp4`
  * `site/assets/demo-gmail.mp4`
  * `site/assets/demo-draggable.mp4`

---

## 一、统一录制规范（先调好，3 条一次录完）

* **窗口尺寸**：Chrome 窗口设为 `1280×800`（与当前 `demo-*.png` 16:10 比例一致），浏览器缩放 `110%` 或 `125%` 让文字和麦克风按钮在手机端也能看清。
* **界面清理**：关闭多余标签页和书签栏（`Ctrl + Shift + B`），切到一个干净的 Chrome Profile，避免暴露隐私信息。
* **推荐工具（Windows）**：
  * 录屏：**OBS Studio**（窗口采集，30fps，MP4/H.264）或 **ScreenToGif**（直接录并裁切）。
  * 压缩成网页秒开 MP4（目标 `< 2.5 MB`）与社媒 GIF：
    ```powershell
    # 压缩为网页静音循环 MP4（H.264, 1280px 宽, 30fps）
    ffmpeg -i raw.mp4 -vf "scale=1280:-2,fps=30" -c:v libx264 -crf 24 -pix_fmt yuv420p -an -movflags +faststart demo-ai-prompt.mp4

    # 导出高质量社媒 GIF（15fps, 960px 宽, 适合 Reddit / V2EX / 即刻）
    ffmpeg -i demo-ai-prompt.mp4 -vf "fps=15,scale=960:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse" demo-ai-prompt.gif
    ```
* **节奏铁律**：前 **2 秒**就必须看到点击麦克风开始变红录音，整条严格控制在 **15–20 秒**，无片头、无废话。

---

## 二、3 条分镜与口播台词

### 场景 A：AI 重度用户 — ChatGPT / Claude 口述复杂 Prompt（18 秒）
* **目标文件名**：`site/assets/demo-ai-prompt.mp4`
* **核心卖点**：带口语卡顿/语气词的自然口述 → 自动去除 `um/uh`、补全标点 → 写入后**自动点亮发送键**。
* **分镜**：
  * `0:00–0:03`：鼠标点击 ChatGPT / Claude 输入框，悬停左侧绿点展开麦克风并点击（按钮变红开始录音）。
  * `0:03–0:11`：用正常稍带口语停顿的语气读出台词（配字幕或后期在画面顶部加 1 行小字标出原话中的 `um / uh`）：
    > *"Um, review this onboarding email for a B2B SaaS product. Uh, keep the tone warm and concise, cut any unnecessary jargon, and give me three subject line options focused on saving time."*
  * `0:11–0:13`：再次点击麦克风停止（按钮变灰转写）。
  * `0:13–0:16`：干净无语气词、带完整标点的 Prompt 瞬间写入输入框，**右下角白色发送按钮自动点亮**。
  * `0:16–0:18`：停顿 2 秒让观众看清结果，或直接点击发送键发出。

### 场景 B：职场 / 外贸写邮件 — Gmail 20 秒口述英文回复（18 秒）
* **目标文件名**：`site/assets/demo-gmail.mp4`
* **核心卖点**：长句口述自动分段落（称呼 / 正文 / 落款），直接可点 Send。
* **分镜**：
  * `0:00–0:02`：Gmail Compose 弹窗已填好收件人 `alex@acme.io` 与主题 `Q4 launch timeline & next steps`，点击正文区域，点亮麦克风开始录音。
  * `0:02–0:12`：一口气口述：
    > *"Hi Alex, thanks for the quick update. Let's move tomorrow's launch review to 3 PM so the design team can walk through the final onboarding screens. I'll share the updated rollout checklist right after lunch, let me know if that time works on your end. Best, Jordan."*
  * `0:12–0:15`：点击停止 → 正文瞬间插入，自动分出 `Hi Alex,` / 两段正文 / `Best, Jordan` 四段格式。
  * `0:15–0:18`：鼠标移到蓝色 `Send` 按钮悬停 2 秒收尾。

### 场景 C：差异化痛点 — 拖拽悬浮麦克风避开原网页按钮（15 秒）
* **目标文件名**：`site/assets/demo-draggable.mp4`
* **核心卖点**：直击竞品（Voice In 等）遮挡输入框 `+` 号或工具栏的高频差评。
* **分镜**：
  * `0:00–0:03`：打开 Gemini / ChatGPT 输入框，点击聚焦，展示默认出现在左侧的绿点/麦克风。
  * `0:03–0:07`：鼠标按住绿点或麦克风，丝滑拖拽到输入框左上方空白处松开。
  * `0:07–0:11`：鼠标去点击原输入框里的 `+` / `Tools` 等按钮（证明完全不被遮挡），再点击移位后的麦克风录一句短句：
    > *"Summarize these notes into three bullet points."*
  * `0:11–0:15`：转写文字正常写入；最后点一下麦克风右上角 `×` 演示一键复位（或展示滚动页面依然跟随）。

---

## 三、录完后的上线步骤

1. 把导出的 3 个 `.mp4` 放入 `site/assets/`。
2. 在 `site/index.html` 底部脚本中将 `ENABLE_DEMO_VIDEOS = false;` 改为 `true;`。
3. 本地用静态服务器预览确认 3 个 Tab 切换、自动静音循环播放正常后，部署到 Cloudflare Pages。

---

## 四、Chrome Web Store 第 1 槽位 YouTube 演示视频脚本（45 秒 · 真人小圆窗 + 边介绍边实操）

* **核心创意（Show, don't tell）**：你不需要干巴巴地念 PPT 介绍功能——**直接对着 Gmail / ChatGPT 说出你的介绍词，让 SayEase 实时把你的介绍写进输入框里**，再现场划词点 `✦` 演示改写、撤销和个人词库记忆。观众看 5 秒就既听懂了产品，又亲眼验了真！
* **画面布局**：`1920×1080`（16:9，30fps），**85% 干净的浏览器屏幕 + 左下角小圆窗真人出镜 + 真人原声**（可用 OBS / Loom / Screen Studio 一键加圆角摄像头）。
* **前置准备**：
  - 打开两个标签页：Tab 1 = Gmail 新邮件弹窗，Tab 2 = ChatGPT 新对话。

### 45 秒一镜到底分镜与口播台词
* **`0:00–0:04`（零废话开场：直接按右 Alt 说话）**
  - 画面：Gmail Compose 光标闪烁，顶部轻字幕 `Press Right Alt — just speak.`
  - 动作：对着小圆窗笑着轻按一下 **`Right Alt`**（麦克风变红），直接开口说：
* **`0:04–0:15`（用产品本身说出产品介绍 + 故意带口语停顿）**
  - 口播（自然带点 `um / uh`，让 SayEase 实时转写）：
    > *"Um hey, I'm building SayEase because typing emails takes way too long, uh especially when you just want to get your thoughts out fast, let's test this right inside Gmail and see how clean it comes out."*
  - 再轻按一下 **`Right Alt`** 停止 → 1 秒后干净标点、去除 `um / uh` 的英文段落瞬间出现在 Gmail 正文里。
* **`0:15–0:28`（核心高光：划词 `✦` 一键润色 + `Email` + `↩` 撤销）**
  - 口播（不录音，纯讲解）：*"Now highlight any part — click the sparkle, pick Proofread, Email, or Shorter..."*
  - 动作：鼠标划选刚才那段草稿 → 右下角弹出品牌青 `✦` → 悬停展示星星缓慢顺时针转动 → 点击在下方弹出菜单（不挡字）→ 点击 **`Email`** → 瞬间变成结构清晰的礼貌邮件，旁边亮起 `↩`（Undo）按钮。
* **`0:28–0:36`（顺手展示「Personal Dictionary」原位一键保存 + ChatGPT 场景）**
  - 口播：*"Got product names or catchphrases you say a lot? Highlight the word, click Remember — saved right in place, no leaving your tab."*
  - 动作：双击选中 **`SayEase`** → 点 `✦` → 点第 4 项 **`Remember`**（旁边瞬间亮起 **`Saved`** 徽章）→ 切到 ChatGPT 标签页，轻按 `Right Alt` 录一句简短 Prompt 写入并点亮发送键。
* **`0:36–0:45`（零门槛收尾）**
  - 画面定格 + 干净字幕：
    - `SayEase — Voice Typing & 1-Click AI Polish`
    - `Right Alt to speak · ✦ to polish · Personal Dictionary built in`
    - `30 free minutes · 50 free daily polishes · No sign-up`

## 五、官网域名绑定与精选徽章清单（零代码）

1. **Google Search Console 绑定官网域名（待后续绑定自定义域名时执行，当前官网为 `https://sayease.pages.dev`）**：
   - 使用与 Chrome Web Store 开发者账号**同一个 Google 账号**登录 [Google Search Console](https://search.google.com/search-console) 验证域名后，即可在商店「商品详情 → 官方网址」下拉选择。
2. **申请 Chrome Web Store 精选徽章（Featured Badge）**：
   - 待 v1.1.5 公开上线、商店页挂上 YouTube 视频，并攒出首批 5–10 条真实用户好评后，通过 Google 官方「Chrome Web Store Featured Badge Self-Nomination」表单提交自荐。

---

## 六、36 秒 Wispr Flow 范式真人配音口播表（精准对齐 `chrome/store/sayease-demo-1080p.mp4`）

> 直接把 `chrome/store/sayease-demo-1080p.mp4` 拖进 **剪映 / CapCut / OBS**，对着时间轴录一条 36 秒真人原声（无需露脸，保留原视频柔和 UI 提示音，音轨降到 50% 当点缀即可）：

| 时间轴 | 画面正在发生什么 | 你的真人配音（自然语速，不用播音腔） |
| :--- | :--- | :--- |
| **`0:00 – 0:01.4`** | Gmail 打开，提示按 `Right Alt` | *(轻声起句)* "Just press Right Alt and speak—" |
| **`0:01.4 – 0:07.5`** | 麦克风变红 + 动态声波（带口语停顿） | *(自然带点停顿念出邮件原话)* *"Um, hey team, I wanted to give a quick update on the SayEase extension... uh, we finished testing yesterday and there are no major bugs left, let me know if you're free at 3pm."* |
| **`0:07.8 – 0:10.0`** | 干净标点文本瞬间写入 Gmail | "Fillers gone, punctuation done." |
| **`0:10.0 – 0:16.4`** | 划选草稿 → 悬停 `✦` 旋转 → 菜单弹在下方 → 点 `Email` | "Highlight any text, click the sparkle, and pick Proofread, Email, or Shorter — without blocking your words." |
| **`0:17.5 – 0:20.5`** | 变成结构化礼貌邮件 + 右下角亮起 `↩` | "Polished right in place, with one-click undo." |
| **`0:20.5 – 0:26.2`** | 高亮 `SayEase` → 点 `✦` → 点 `Remember` 变 `Saved` | "Use product names or custom terms? Click Remember — SayEase nails them every time." |
| **`0:26.2 – 0:32.2`** | ChatGPT 拖拽绿点 → 写入干净 Prompt 点亮发送键 | "Drag the mic anywhere in ChatGPT, Claude, or Gemini." |
| **`0:32.2 – 0:36.0`** | 片尾卡（`sayease.pages.dev`） | "Thirty free minutes, no sign-up. Try SayEase free on Chrome." |
