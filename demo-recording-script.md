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
