# SayEase 听写：竞品拆解与首版方案

日期：2026-10-26，2026-10-27 复核，2026-10-29 改首版形态，2026-11-14 Web 插件版核心流程以录屏 web-demo 为准（第 5.7 节），2026-11-15 产品名定为 SayEase，以“不公开”方式上架 Chrome 应用商店（第 11 节）

我们的产品叫 **SayEase**。文中的 Voicy 是被拆解的竞品，不是我们的名字。商店名称、图标和文案都不能出现 Voicy。

## 0. 2026-10-29 的决定

手机上的差异化先不做。iPhone 和 Android 键盘已经免费提供“有输入框就能听写”。在证明我们比系统听写更准之前，不开发 iOS、Android。验证放在 PC 上，第一形态是 Chrome 扩展。

- 录音是点一下开始、再点一下结束。不按住。
- 验证期没有服务端。扩展的 service worker 直接请求转写接口，转写结果只存在 `chrome.storage.local`。测试者自己填写 API key，密钥不打进安装包。**2026-11-15 改为：** 加一个只做转发和计额度的服务端，用户不填 key，送 30 分钟免费，用完付费（第 5.8 节）。
- 验证期不用 `gpt-transcribe`。用 Groq 的 `whisper-large-v3-turbo`，免费档免信用卡。同一套请求形状以后可以换成别的兼容接口。
- 能复制到其他端的是转写函数和测试集，不是扩展的页面注入代码。

手机只在单独一场对比里赢过 iPhone 听写和 Gboard 之后才重开。PC 上如果也赢不过 Windows 语音输入（Win+H）或 Mac 听写，整个产品停止。

## 0.1 复核摘要（2026-10-27，形态结论已被上一节取代）

**可行性结论：技术上可行，价值上还没验证。**

- 速度和准确度：**还没有任何实测**。第 5.1 节的 3 秒、5% 都是待验证的提案，不是已达到的结果。
- 用户画像是假设，来自创始人口述加常识，没有访谈过。

复核时发现并已修改的问题：

| # | 发现的问题 | 改动 |
|---|---|---|
| 1 | 首版画面写的是“按住录音”。关节痛、手抖的人很难一直压住按钮，和画像矛盾 | 改为点一下开始、再点一下结束（5.1、5.3、5.5、5.6） |
| 2 | 验收只用 5 段录音、最多错 1 处，样本太小，也没有 60 岁以上的真人声音 | 改为 30 段，至少 5 位 60 岁以上的说话者（第 8 节） |
| 3 | 没有和手机自带听写比较。这是最直接的替代品 | 加入头对头对比，作为第一个止损条件 |
| 4 | 画像写得像事实。Voicy 老年用户的比例和折扣比例都是创始人口述 | 标〔假设〕，用访谈验证（E2） |
| 5 | 后续路线低估了 iOS 键盘的难度：键盘扩展不能直接用麦克风 | 第 3.4 节更正，形态演进里单列（第 7 节） |
| 6 | 没写谁来找到这个 App、谁来付钱。老人本人通常不会自己搜 | 加入风险表和付费探针（第 8、10 节） |
| 7 | 只有“做什么”，没有“不通过怎么办” | 加入调优顺序、阶段门槛和决策规则（第 9 节） |

下面第 1 到 4 节是竞品拆解，第 5 节是首版决定，第 6 到 10 节是本次新增的可行性、演进、验证、迭代和风险。

研究对象是 Chrome 扩展 [Voicy - Speech-to-Text Dictation & Voice Typing](https://chromewebstore.google.com/detail/voicy-voice-to-text-power/hgegmplalfpnkfahiikedaghinbocfdd)（版本 2.4.0，2026-10-23 更新，2.59 MiB，102 个评分）。界面以本次附上的商店宣传图为准。补充来源是 [扩展产品页](https://usevoicy.com/speech-to-text-chrome-extension)、商店文案，以及桌面帮助文档（标注了适用范围）。标 **〔可见〕** 的来自宣传图，标 **〔商店〕** 的来自商店或产品页原文，标 **〔推断〕** 的是实现判断，不是对方公开的架构。

## 结论

Chrome、Web、iOS、Android 可以共用**一套转写和账号服务**，不能共用**一套客户端运行时**。

用户买的不是“一个能录音的 App”，而是“文字出现在我已经打开的输入框里”。四端插入文字的系统接口不同：

| 端 | 用户看到的插入方式 | 实际接口 |
|---|---|---|
| Chrome 插件 | 当前网页输入框里直接出现文字 | Content script，写入 `input` / `textarea` / `contenteditable`，并处理 iframe |
| Web | 只能写进**自己的网页** | 普通页面脚本。不能改 Gmail、Docs、ChatGPT |
| iOS | 任意 App 的输入框 | 自定义键盘扩展 |
| Android | 任意 App 的输入框，保留原键盘 | 无障碍服务写入焦点节点，加一个悬浮麦克风 |

Expo、React Native、Flutter、Capacitor、PWA 都覆盖不到这四条插入路径。Chrome 插件和账号网站可以是同一套 TypeScript。iOS 键盘和 Android 无障碍服务仍然是各自的原生代码。

上面是 Voicy 自己的多端做法。本项目的验证顺序放在第 5 节和第 7 节：先做 Chrome 扩展，用免费转写和本机存储把速度、准确度测完。手机端先搁置。

## 1. Chrome 插件的用户功能

### 1.1 在网页输入框里听写

0. 支持多种输入框：
  - 邮件：gmail,QQ
  - 对话框：claude,doubao
  - 搜索框：google，百度
1. 在任意网站点进输入框后，旁边出现 Voicy 控件。**〔可见〕** 收起时是小按钮；产品页写的是蓝点，悬停后展开。
2. 展开后的控件含三个动作：**〔可见〕** 关闭、火花（AI）、麦克风。
3. 点麦克风开始，再点一次停止。停止后文字出现在当前输入框，不用把草稿拷到另一个标签。**〔商店〕**
4. 也可以用快捷键开始录音。宣传图写的是按住 Ctrl + Space。**〔可见〕** 商店只说“麦克风或已配置的快捷键”，没有写明插件里是按住还是点一下切换。桌面端 3.0.0 的帮助文档写的是点一下开始、再点一下停止，录音中按 Esc 取消。那是桌面端，不要直接当成插件行为。
5. 录音中输入区域旁有红点。**〔可见〕** Gmail 写信窗口底部。
6. 用户先看文字，再自己发送或保存。**〔商店〕**
7. 插件弹窗里也可以点 Start Recording。弹窗有一块“Your transcript will appear here”。**〔可见〕** 这是输入框插入失败时的本地兜底，还是每次都预览，宣传图没有写清。
8. 按网站开关。**〔可见〕** 弹窗里 LinkedIn.com 有独立的开/关。关掉后该站不出现控件。
9. 关闭控件上的 X 后，这次不再显示悬浮按钮。**〔可见〕** 刷新或再次聚焦后是否回来，公开材料没写。

### 1.2 它声称能写进去的网站

商店和产品页点名的网页：Gmail、Outlook、Word 网页版、Excel、Google Docs、Slack、Notion、LinkedIn、WhatsApp、ChatGPT、Claude、Gemini，以及评论、表单、客服后台。宣传口径是 20,000+ 网站、10,000+ 网站两种说法并存。**〔商店〕**

还声明可装在 Brave、Edge、Opera、Arc、Vivaldi 上。**〔商店〕** 这些都是 Chromium，同一套 MV3 扩展通常能装。Firefox 不在这份清单里。

Google Docs 是单独的难点。**〔推断〕** Docs 的正文是自绘编辑器，不是普通 `contenteditable`。插件如果真能写进 Docs，走的是模拟粘贴或 Docs 自己的输入通道，不能和 Gmail 正文共用一段插入代码。

### 1.3 转写结果

10. 自动标点。**〔商店〕〔可见〕** 样例邮件里有逗号、破折号和句号。宣传语是 “Error-free punctuation”。
11. 自动改语法，让句子读起来完整。**〔商店〕** 样例比口语更完整（“I'll adjust my plans accordingly”），这是整理，不是逐字稿。
12. 用口头指令起草或改写已有文字。**〔商店〕**
13. 把这段话翻译成另一种语言。**〔商店〕**
14. 火花按钮和麦克风并排。**〔可见〕** 商店没有给这个按钮起名字。和“改写 / 翻译 / 起草”是同一组能力的可能性最大，但是按钮点开后的菜单没有公开截图。
15. 50 种以上语言，自动判断，不用先切换语言。产品页点名英语、德语、法语、西班牙语、葡萄牙语、阿拉伯语、印地语、中文、俄语。**〔商店〕** 可以在一句里混用两种语言是产品总宣传，插件页写的是自动检测。
16. 准确率宣传是 99% 或 99%+。**〔商店〕** 这是营销数字，没有公开测试集。
17. 扩展自己的界面语言有 11 种：德语、英语、印尼语、西班牙语、法语、意大利语、巴西葡萄牙语、希伯来语、印地语、简体中文、日语。**〔商店〕** 这是界面语言，不是听写语言。

### 1.4 账号、时长和价格

18. 免费 30 分钟录音，不绑卡，试用期内功能全开。**〔商店〕**
19. 用完后的公开价格：月付 $8.49，年付 $82，终身 $260。**〔商店〕** 商店标记了应用内购买。
20. 团队版 $6.79/人/月，至少 3 人。出现在扩展产品页的价格区。**〔商店〕**
21. 一次购买覆盖桌面、浏览器和手机，账号要一致。来源是帮助中心 [plans-and-billing](https://usevoicy.com/help/plans-and-billing/)，不是插件截图。
22. 弹窗右上角有账号头像。**〔可见〕** 登录方式（Google / 微软）在桌面帮助里出现过，插件弹窗截图没展开。
23. 反馈入口。宣传图写 kourosh@meetwaves.com。商店支持邮箱是 kourosh@usevoicy.com，开发者邮箱是 ghaffarikourosh8@gmail.com。

### 1.5 隐私（插件这一端）

24. 插件走云端转写。产品页 FAQ 写明：Chrome 扩展使用 cloud-based transcription；离线模式只在 Mac、Windows、Linux 桌面版，25 种语言。插件没有离线听写。
25. 处理完不在他们的数据库里保留录音和转写。**〔商店〕** 同页又说转写只存在用户设备上。两句合在一起的意思是：服务端不留档，设备上可以留一份。弹窗里的 transcript 区域是设备上的那一份。桌面端那套 3 天 History、保留最近 10 条音频、失败重试和下载音频，帮助文档写的是桌面版 3.0.0，不能算进插件功能。

## 2. 其他端已经有、但不算插件功能

这些决定“一套栈要不要覆盖”，但不是 Chrome 2.4.0 的公开功能。

| 功能 | 端 | 来源 |
|---|---|---|
| 全局快捷键，在浏览器外面的窗口插入文字 | Mac / Windows / Linux | 桌面帮助，Electron 应用 |
| 自定义快捷键，含鼠标侧键 | 桌面 | [recording-shortcut](https://usevoicy.com/help/recording-shortcut/) |
| Esc 取消，结果不粘贴 | 桌面 | 帮助文档 |
| 个人词典，约 600 字符，本机保存，可导入导出 | 桌面 | [dictionary](https://usevoicy.com/help/dictionary/) |
| 语音快捷短语（说“my email”展开成邮箱） | 桌面 | 词典帮助里提到 Voice shortcuts |
| 单独的 Rewrite Mode 快捷键 | 桌面 | 快捷键帮助 |
| 本机 History：复制、删除、关闭、失败重试、下载音频 | 桌面 | [dictation-history](https://usevoicy.com/help/dictation-history/) |
| 离线转写，25 种语言 | 桌面 | 产品页 FAQ |
| 文件转写（上传一个音频文件） | 桌面，付费 | plans-and-billing |
| 自定义键盘，系统里每个 App 都能听写 | iOS，仅 iPhone，iOS 17.6+ | App Store |
| 悬浮麦克风 + 无障碍服务，不替换 Gboard / 三星键盘 | Android | 官网 Android 页 |
| iOS 终身价 $219.99，和官网 $260 不同 | iOS 内购 | App Store |

## 3. 各端用什么做

转写模型按 2026-10-24 的 OpenAI 价格：文件转写 `gpt-transcribe` 约 $0.0045/分钟。`whisper-1` 和 `gpt-4o-mini-transcribe` 已弃用，2027-02-26 关闭。实时流转写 `gpt-live-transcribe` 约 $0.017/分钟，20 分钟/天就会超过 $8.49 的月费。插件宣传图是“说完再出字”，和文件转写一致。密钥放在自己的服务端，不放进扩展包、网页包或 App 包。

### 3.1 四端共用的服务

一个 HTTP API 就够：

- 上传一段录完的音频，返回文本
- 可选的第二次调用：加标点、改写、翻译、执行口头指令
- 账号、30 分钟额度、订阅状态
- 个人词典和快捷短语如果要做，也放在这里，作为转写请求的提示词。桌面版把词典限制在约 600 字符，这个上限适合直接放进提示词

服务用什么语言都可以。和插件、网站同仓时用 TypeScript（Node 或 Cloudflare Workers）最省事。

### 3.2 Chrome 插件

Manifest V3，TypeScript。WXT 或 Plasmo 负责打包、权限和多入口。界面用 React 或原生 DOM 都行，悬浮层要放在关闭的 Shadow DOM 里，避免被网页 CSS 弄乱。

用户功能对应的插件结构：

| 功能 | 实现 |
|---|---|
| 所有网站、含 iframe | `content_scripts`，`all_frames: true`，匹配 `<all_urls>` |
| 聚焦后出现控件 | 监听 `focusin`，判断 `input`、`textarea`、`contenteditable` |
| 按站开关、关闭按钮 | `chrome.storage.local` 存域名开关 |
| 麦克风、红点、再点停止 | 录音放在扩展的 offscreen 文档（`USER_MEDIA`），录完把 blob 交给后台。不在内容脚本里 `getUserMedia`：那样按网页的源申请权限，每个网站各弹一次，站点禁用麦克风时录不了（第 5.7 节） |
| 快捷键 | `chrome.commands`，或内容脚本监听按键。页面自己的 Ctrl+Space 会冲突，要能改键 |
| 写回输入框 | `document.execCommand("insertText")` 或设置 value 后派发 `input`。每个大站（Gmail、Slack、Notion、ChatGPT）单独试 |
| Google Docs | 单独路径，优先验证，不和普通输入框绑在一起 |
| 弹窗里的录音和预览 | `action` popup。预览只是本地显示 |
| 登录和额度 | 后台 service worker 拿 token，内容脚本不接触 API 密钥 |
| 11 种界面语言 | `_locales` |

体积 2.59 MiB 说明对方不是一段小脚本，**〔推断〕** 带了框架和打包运行时。功能本身不需要这么大。

### 3.3 Web

Web 做两件事，都和插件共用 TypeScript 类型和 API 客户端：

- 账号、额度、付费、团队席位
- 一个自己的输入框，用来试听写

Web 做不到插件那条主路径。浏览器不允许一个普通网站改 Gmail 的 DOM。所以“Write with your voice on every website”不是 Web 功能，是插件功能。

### 3.4 iOS

系统键盘扩展（`UIInputViewController`）才能在每个 App 里插入文字。

**键盘扩展不能直接用麦克风。** Apple 的 [App Extension Programming Guide](https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/CustomKeyboard.html) 写明自定义键盘没有麦克风权限，不能直接听写（这份文档是存档版，但开发者社区和现有的听写键盘仍按这个限制做）。通行做法是：键盘用 URL scheme 跳到主 App，主 App 录音和转写，结果通过 App Group 交回，键盘再用 `textDocumentProxy.insertText` 写入。联网和共享容器要用户打开“完全访问”。让主 App 在后台继续录音要用后台音频模式，上架审核时要解释。

结果是 iOS 上“字直接出现在光标处”的体验里有一次跳转，不是点一下就好。这对手抖的用户是额外一步，进入第 7 节 V2 之前要先用原型确认能不能接受。

容器 App 用 SwiftUI 做登录、额度、词典。键盘目标用 Swift。Expo 可以做容器里的设置页，键盘仍然是 Swift，而且不能用 Expo Go 验证。

### 3.5 Android

`AccessibilityService` 往当前焦点写入文字，`SYSTEM_ALERT_WINDOW` 画悬浮麦克风。用户保留原来的键盘。这是 Voicy Android 页公开的做法。

无障碍权限要在 Play 说明里解释清楚，并且真的用来输入文字。服务写成 Kotlin。Expo 模块可以包一层，服务代码仍然是 Kotlin，不能在 Expo Go 里跑。

## 4. 能不能一套技术栈覆盖四端

不能用一个 App 工程覆盖四端的主路径。能共用的是下面这条线：

```text
录音文件
  -> 同一个转写 API
  -> 同一个标点 / 改写 / 翻译 API
  -> 同一个账号和分钟数
  -> 各端自己的“把文字放进输入框”代码
```

| 方案 | Chrome 全站输入框 | 自己的网站 | iOS 全系统 | Android 全系统 |
|---|---|---|---|---|
| 一个 TypeScript 服务 + 四层薄壳 | 能 | 能 | 能，壳是 Swift | 能，壳是 Kotlin |
| 只做 Chrome 扩展 + 上述服务 | 能 | 只能做账号站 | 不能 | 不能 |
| Expo / React Native 一个工程 | 不能 | 能做一个 App 内输入框 | 不能进其他 App | 不能进其他 App |
| Flutter 或 Capacitor 一个工程 | 不能 | 能做一个 App 内输入框 | 不能作为系统键盘 | 不能作为无障碍输入 |
| 一个 PWA | 不能 | 只能自己的页面 | 不能 | 不能 |

“薄壳”是指各端只负责录音、权限和插入文字，转写协议共用一个包。Chrome 壳和网站是 TypeScript。iOS 壳是 Swift。Android 壳是 Kotlin。这是一套**服务**加三种**客户端语言**，不是一套 UI 框架。

听写质量和速度的验收在第 5.1 节。验证载体是 Chrome 扩展，不是手机 App。

## 5. 首版决定

### 5.1 核心诉求

语音转文字的**响应速度**和**准确度**是这款产品的核心诉求。界面、平台数量、改写和付费都排在这两项后面。

速度是用户点停止到**整段文字**出现在屏幕上的时间。准确度是这段文字能不能照着发出去：意思没有被改写，人名、时间和药名正确，句子有基本标点。Voicy 宣传的“写得更长、更专业”会改变原话。给这组用户，改写算错误，不算加分。

| 指标 | 通过 | 失败 |
|---|---|---|
| 速度 | 15 秒的一段话，点停止后 3 秒内出全文（中位数），最慢的 1/20 不超过 8 秒。家里的宽带测一次，再换一个普通 Wi-Fi 测一次 | 中位数超过 8 秒。用户会以为坏了 |
| 短消息 | 一两句回复，用户看完就愿意用，不再改字 | 还要改多个词才能发 |
| 关键信息 | 30 段里的关键项（人名、时间、数字、药名）错误率不超过 5%，**并且不到 Windows 语音输入或 Mac 听写的一半** | 一个关键项错就记一次。错误数和系统听写差不多就不通过（见第 8 节） |
| 标点 | 听的人不用自己补句号和问号 | 整段连在一起 |
| 忠实 | 只做标点，不增加用户没说的句子 | 模型把话改写成另一封“更专业”的邮件 |

表里的数字都是**提案，没有实测**。样本只有 30 段，用来决定做不做，不是统计结论。

等待时的提示以第 5.7 节为准：红点缩回，麦克风变浅灰，表示正在转写。这段等待用录完再上传的文件转写，不用实时流。实时流约 $0.017/分钟，每天 20 分钟就会超过 Voicy 的 $8.49 月费，而且首版要的是整段带标点的结果。

### 5.2 用户画像

**〔假设〕** 下面的人物是工作假设，不是访谈结果。依据只有 Voicy 创始人在视频里的口述（60–70% 是职业人士，20–30% 是老年或残障用户；他父亲是在电脑前写邮件）和常识。访谈（第 8 节 E2）用来验证或推翻它。

只服务说得清楚、打字很累的人。听障人士如果无法开口，语音输入帮不到他们。说话含糊、需要别人猜词的人，也不在首版里。

**首版的人：在电脑前写字的人。** 用 Windows 或 Mac，邮件和文档在浏览器里。系统已经有 Win+H 或 Mac 听写，但标点、人名经常要改。手可以点一下大按钮，不适合按住，也不适合去找很深的系统设置。

**搁置的人：Helen，74 岁，主要用手机。** 手指关节痛，WhatsApp 和邮件是女儿装的。iPhone 或 Gboard 已经能在输入框里听写。在单独一场对比证明我们明显更准之前，不为她做 App。Marcus（手腕疼痛、手抖、主要用手机）同样搁置。

**只在第一天出现的人：成年子女。** 在 Chrome 里加载扩展、填一次 API key、允许麦克风。之后不代替每天使用。

### 5.3 使用场景

| 场景 | 用户在做什么 | 速度和准确度 | 首版要完成的动作 |
|---|---|---|---|
| 在网页里写一封短邮件 | Gmail 或普通输入框，一两句 | 速度优先。错一个普通词还能接受，错名字不能 | 点一下开始，说完再点一下，文字出现在输入框里 |
| 邮件里有人名和时间 | 发错会有后果 | 准确度优先。先看字，不对就整段重说 | 同一颗按钮再点一次，覆盖或重插这一段 |
| 第一次打开 | 子女在旁边 | 第一句就要出字 | 允许麦克风，填自己的 API key，说一句练习句 |
| 结果不对 | 名字或时间错了 | 补救 | 整段重说。首版不提供键盘改字 |

不进首版的场景：手机输入框、电脑上浏览器以外的窗口、改写成更专业的邮件、离线、20,000 个网站逐个适配。

### 5.4 首版形态：Chrome 扩展

首版是 Chrome 扩展。开发时用开发者模式加载 `dist`。发给测试者走 Chrome 应用商店，可见性选“不公开”（Unlisted）：搜索不到，只有拿到链接的人能装。上架流程见第 11 节。

2026-11-15 的决定：原计划首版不上架。改成先上架，是为了让测试者不用开开发者模式、也能自动收到更新。每个测试者仍然用自己的 Groq key，没有服务端。

手机先放弃。iPhone 听写和 Gboard 已经是免费的“有输入框就能转写”。差异化只有“关键项明显更准”这一条。这条没测出来之前，做 iOS 键盘或 Android 无障碍服务是在重复系统功能，而且 iOS 键盘还不能直接用麦克风（第 3.4 节）。测输了就不再做这两端，留在 PC。

PC 上也有免费平替：Windows 语音输入（Win+H）和 Mac 听写，它们同样能把字打进浏览器。所以 Chrome 不是没有对手。选它是因为验证最轻：开发时一个未打包的扩展当天能跑。分发只需要一个一次性 $5 的开发者账号。对照组就在同一台电脑上。

普通网站不做首版。网页里的 `fetch` 会被 CORS 拦住，直连 Groq 或 OpenAI 要自己的服务端。扩展的 service worker 在声明了 `host_permissions` 之后可以直连，这是 Chrome 比网站更适合“无服务端验证”的原因。来源：[Chrome 扩展的跨域请求](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests)。内容脚本里的请求仍然走网页的源，所以转写请求必须放在 service worker，不能放在内容脚本。

录音是**点一下开始、再点一下结束**。不按住，也不在静音时自动结束。老人说话中间停顿长，按住和静音截断都会把句子切碎。录音中的提示以第 5.7 节为准：红点加呼吸光晕，不显示秒数。单次上限 60 秒。快捷键不进第一次验证；以后如果加，也是点一下切换，不是按住 Ctrl+Space。

### 5.5 技术栈

验证期没有自己的服务端。2026-11-15 起改为第 5.8 节的转发服务端，下表里“密钥”一行作废：key 只在服务端。

| 层 | 选择 | 原因 |
|---|---|---|
| 壳 | Manifest V3 扩展，TypeScript。先不要 Plasmo / WXT 的页面注入框架 | 未打包加载就能测。框架留到插入逻辑变多以后 |
| 可复制的核心 | 一个不引用 `chrome.*` 的 `transcribe(blob)` | 以后桌面端、如果重开的手机端，都调用这个函数。复制的是函数，不是内容脚本 |
| 转写 | Groq `whisper-large-v3-turbo`，`https://api.groq.com/openai/v1/audio/transcriptions` | 免费档免信用卡。请求形状和 OpenAI 的音频转写接口相同，换模型只改 host 和 model |
| 密钥 | 测试者把 key 贴进扩展的选项页，存在 `chrome.storage.local` | 打进安装包的 key 会被解包拿走。公开分发之前不能这样做 |
| 数据 | 转写文本存在本地。请求结束后丢掉音频 blob | 验证期没有账号，也没有要同步的数据 |
| 插入 | 第二步才做：普通 `input` / `textarea` 用 `insertText` | 第一天只在扩展弹窗里出字，用来测速度和准确度。Gmail、Docs 不进第一次验证 |
| 录音 | 点一下开始，再点一下结束。单声道。不按静音截断 | 和画像一致 |

**服务端什么时候才需要：** 用我们的 key 替用户付费，或者做分钟额度的时候。“不公开”上架、每人用自己的 key，不需要服务端。那之前加服务端只会拖慢验证。网站形态反而从第一天就需要服务端，所以网站不是这条路径的起点。

**`gpt-transcribe` 的平替，按验证顺序：**

| 引擎 | 费用（2026-10-29 查到的公开价） | 在验证里的角色 |
|---|---|---|
| Groq `whisper-large-v3-turbo` | 免费档：20 次/分钟，2000 次/天，每小时 7200 秒音频，每天 28800 秒。付费 $0.04/小时。Groq 公布的词错误率约 12% | **主引擎。** 30 段测试用不满免费档 |
| Groq `whisper-large-v3` | 同一免费档。付费 $0.111/小时。公布的词错误率约 10.3% | 人名不过时换这一档，仍然不花钱 |
| Windows Win+H、Mac 听写 | 系统自带 | **对照组。** 不是产品 |
| 浏览器 Web Speech API | 不花钱，音频交给 Google | 只作对照。它就是浏览器自带识别，拿来当产品就没有差异 |
| Transformers.js 本地 Whisper | 不花钱。大模型要下载几百 MB 以上 | 验证通过之后的隐私方案。老电脑上很难稳定进 3 秒 |
| Cloudflare Workers AI 的 Whisper | 每天 10000 Neurons 免费，大约 200 分钟。但是要部署一个 Worker | 这就是服务端。验证期不引入 |
| OpenAI `gpt-transcribe` | 约 $0.0045/分钟 | 只有 Groq 两档都输给系统听写时，用同一批 30 段再测一次。费用不到 $1。用来判断是模型档次不够，还是这条产品不成立 |

Groq 公布的词错误率是他们自己的测试集，不是我们的 30 段，不能当成已经通过。文档：[Groq Speech to Text](https://console.groq.com/docs/speech-to-text)，[Groq Rate Limits](https://console.groq.com/docs/rate-limits)。

**2026-11-17 再核对限额：** 上表里“免费档 20 次/分钟、2000 次/天、每小时 7200 秒、每天 28800 秒”是 2026-10-29 记的。2026-11-17 再打开 [Rate Limits](https://console.groq.com/docs/rate-limits)，页面把当前这张表称作 **Developer 档的基础限额**，Whisper Turbo 那一行的数字和上表相同，并写明更高限额要单独申请。这一页没有另附一张免费档数字表。免费档本身还在：[Billing](https://console.groq.com/docs/billing-faqs) 写 Free 是 $0，升级到 Developer 才要绑卡，升级后按公布价格计费，Turbo 是 $0.04/小时，并且[单次不足 10 秒按 10 秒计费](https://console.groq.com/docs/speech-to-text)。[每月消费上限](https://console.groq.com/docs/spend-limits)只在付费档才有，达到上限后新请求被拒绝。所以不能从这张表推出“免费档不够、一升级就够多人用”。自己组织的当前限额以控制台 Limits 页为准。

界面语言先用英语。如果 E2 发现试听的人说中文，30 段录音和界面一起换成中文，不另做一端。

### 5.6 首版范围

做：

- 扩展弹窗：点一下开始，再点一下结束，大字显示全文，记下点停止到出字的时间
- 选项页只放 API key
- 转写结果存本地，音频不留
- 用第 5.1 节的表，对照 Win+H 或 Mac 听写

准确度通过之后才做：

- 把文字插入当前页面的普通输入框，交互按第 5.7 节
- 5 到 10 个常用名，作为提示词传给 Groq

不做：

- 自己的服务端、账号、支付
- iOS、Android
- 网站、桌面全局快捷键
- Gmail / Google Docs 的单独适配
- 改写、翻译、离线、按住录音、静音自动结束

### 5.7 Web 插件版核心流程（V1，以录屏为准）

**核心流程以录屏 `sayease/web-demo` 为准**（GIF，约 32 秒，深色模式的 Google 搜索框，两次听写）。本文其他地方的描述和录屏不一致时，按录屏改。录屏里没有出现的行为标 **〔待定〕**，写代码前再定。

V0 弹窗不变。这一节是 V1 的交互，E0 通过之后才写代码（第 7 节）。

**控件状态**

| 状态 | 样子 | 进入 | 离开 |
|---|---|---|---|
| 隐藏 | 不显示 | 页面上没有聚焦的输入框 | 点进输入框 |
| 可见 | 输入框左侧外面一个发光的蓝色小圆点，和第一行文字对齐。不盖住输入框，也不盖住网站自己的下拉 | 点进输入框后约 0.1 秒出现。展开态收起后也回到这里 | 鼠标移到圆点上。输入框失焦〔待定〕 |
| 展开 | 白色圆形麦克风，左上角一个关闭 X（约为麦克风一半大，压在麦克风边缘上方）。指针停在控件上满 5 秒且还没开始录音时，才出现设置齿轮：左侧有空位时在麦克风左边，左侧不够时在麦克风下方 | 鼠标悬停圆点，约 0.3 秒的展开动画 | 点麦克风。鼠标离开约 3 秒后收回圆点 |
| 录音中 | 麦克风变成红点，外圈有呼吸光晕。X 和齿轮仍在。不显示秒数 | 点麦克风，立即变红 | 再点一次 |
| 转写中 | 红点缩回，麦克风图标变浅灰。没有转圈或文字 | 点红点 | 文字写入后回到展开 |

**流程**

1. **呼出：** 点进输入框，左侧出现发光圆点。
2. **展开：** 鼠标悬停圆点，展开成麦克风、设置和关闭。这时还没有录音。
3. **开始录音：** 点麦克风，变成红点加呼吸光晕。
   - 点麦克风之后，输入框里的光标还在。控件不抢焦点。
   - 录音中鼠标移开，控件不收起。
4. **结束录音：** 再点一次，红点缩回，麦克风变浅灰，表示正在转写。
5. **写入：** 文字写进输入框，光标停在新文字末尾。
   - 输入框里已有文字时，新文字接在光标处，中间补一个空格（“today. How about…”），不覆盖原来的字。
   - 网站把写入当成用户输入。录屏里 Google 的联想下拉跟着刷新成了新文字，所以写入要派发 `input` 事件。
6. **回到可见：** 写入后控件停在展开态，可以直接点麦克风说下一段。鼠标离开约 3 秒后收回成圆点。

录屏里的两次听写，作为参考：

| | 录音时长 | 点停止到出字 | 结果 |
|---|---|---|---|
| 第 1 次 | 约 5 秒 | 约 0.9 秒 | “Hello, tell me about the weather today.” |
| 第 2 次 | 约 9 秒 | 约 1.6 秒，含约 0.6 秒红点缩回的动画 | 接在后面：“How about go with me for an unexpected trip?” |

时间按 GIF 帧间隔估算，误差约 0.1 秒。只有两段，录屏也没写用的是哪个转写模型，所以不能算第 5.1 节的速度已经通过。结果有大写和句末标点。第二句的口语语法 “How about go with me” 原样保留，没有被改写，符合第 5.1 节的“忠实”。

**录屏没有覆盖的〔待定〕**

- 点 X 关掉的是这个输入框、这个页面，还是这个网站。第 1.1 节第 8、9 条是竞品的做法。
- 设置齿轮打开什么。验证期只有选项页：API key 和允许麦克风。1.1.0 起齿轮打开侧边栏（第 5.8 节）。
- 第一次使用、还没允许麦克风或没填 key 时，点麦克风会怎样。
- 转写失败（401、断网、空音频）：不写入文字，控件怎么提示，录音要不要留着重试。
- 录音中输入框失焦、切换标签页、按 Esc。
- 光标在已有文字中间，或者选中了一段文字：插入还是替换。
- 输入框失焦后圆点是否消失。录屏最后一帧圆点消失了，但看不到失焦的动作。
- `textarea`、多行文本和 `contenteditable`。录屏只有一个搜索框。

**实现要点**

- 录音放在扩展的 offscreen 文档（`USER_MEDIA`），不放在内容脚本。内容脚本里的 `getUserMedia` 按网页的源申请权限，每个网站单独弹一次麦克风授权，网站用 Permissions-Policy 禁了麦克风就录不了。offscreen 文档是扩展自己的源，在选项页点一次“允许麦克风”就够。
- 转写请求放在 service worker 或 offscreen 文档，不放在内容脚本（第 5.4 节，CORS）。
- 点控件不抢焦点：控件在 `mousedown` 时取消默认行为，写入前确认焦点还在原来的输入框。
- 写入用 `insertText`，让网站收到 `input` 事件。和已有文字之间按需补一个空格。
- 控件放在关闭的 Shadow DOM 里（第 3.2 节）。

### 5.8 侧边栏设置、免费额度和付费（2026-11-15 决定）

**模式：** 装好就能用，不登录，不填 key。先送 30 分钟免费录音，用完提示付费，付费后继续用。目的是让用户先用习惯，再决定付不付钱。这一节取代第 0、5.5 节里“没有服务端、每人填自己的 key”的做法。

**2026-12-22 改为：** Windows 桌面端首次安装必须用 Google 登录，不能跳过。Google 账号 ID（`sub`）是用户身份，邮箱用于展示和支持。`install_id` 仍表示这一台设备上的这一次安装。免费额度和 Pro 记在 Google 账号上，同一账号重装后恢复。Chrome 扩展在接上 Google 登录之前，仍按 `install_id` 识别。

**点扩展图标：** 在浏览器右侧打开侧边栏（Chrome `sidePanel`），不再弹出小窗口。页面里控件上的齿轮也打开同一个侧边栏。

**侧边栏的界面：** 照 Voicy 商店宣传图里的设置面板克隆（`req.md` 第 1.1 节第 7、8 条和第 1.4 节第 22 条描述的那张图）。品牌换成 SayEase：logo、名字、反馈文字和邮箱都是我们自己的。

| 区块 | 来源 | 内容 |
|---|---|---|
| 顶栏 | 宣传图 | 左边青绿色麦克风 logo 加 “SayEase”。右边灰色圆角 “•••” 按钮和紫色圆形头像 |
| 按网站开关 | 宣传图 | 标题 “Enable/Disable SayEase”。白色圆角卡片，眼睛图标，当前标签页的网站名，蓝色开关。关掉后这个网站不出现控件 |
| 录音 | 宣传图 | 黑色圆角 “Start Recording” 按钮，录音中变成 “Stop Recording”。下面是 “Your transcript will appear here” 文本框，转写结果显示在这里，可以复制 |
| 用量 | **我们设计，宣传图里没有** | 免费时显示剩余分钟和进度条。付费后显示 “SayEase Pro” |
| 付费墙 | **我们设计** | 免费额度用完后，用量卡片变成三档价格按钮和 “Already paid? Enter license key” |
| 反馈 | 宣传图 | “Share feedback!” 加一段自我介绍和联系邮箱。文字和邮箱换成我们的 |
| “•••” 菜单 | **我们设计** | Microphone settings、Enter license key、Privacy policy |
| 头像 | **我们设计** | 不登录，所以不显示名字首字母。紫色圆里放一个人形图标，点开跳到用量卡片 |

宣传图的取色：logo `#1AA4A4`，开关 `#4996E8`，按钮 `#1E1E1E`，卡片和文本框描边 `#EAEAEA`，“•••” 底色 `#EDEDED`，头像 `#5F6ABC`，正文 `#3C3C3C`，占位文字 `#8E8E8E`，面板背景从白色渐变到浅青。

**额度规则**

| 项 | 规则 |
|---|---|
| 免费额度 | 每个安装 30 分钟录音，一次性，不按天重置 |
| 怎么计时 | 按 Groq 返回的实际音频时长算，不信客户端报的时长 |
| 用户身份 | 扩展第一次运行时生成一个随机安装编号，存在 `chrome.storage.local`。不登录，不收集邮箱 |
| 额度用完 | 点麦克风不再录音，直接打开侧边栏显示付费墙。录音中途用完的那一段照常转写 |
| 重装刷额度 | 接受。服务端按 IP 每天 60 分钟封顶免费额度。Groq 的每月消费上限只在付费的 Developer 档才有（第 5.5 节，2026-11-17） |
| 付费用户 | 不限分钟，但每天 3 小时的合理使用上限，防止被拿去批量转写 |

**使用流程图**

从安装到 Pro 之后继续录音。商店下载不在这张图里。安装完成只生成安装编号并打开麦克风设置页，不请求 `/v1/status`。剩余秒数是 `max(0, 1800 - used_seconds)`，由 Worker 计算。结账的密钥、限流和复用见后面的付费流程，这里按现在已经走通的请求来画。重装后如何找回 Pro 还没定，不画进这张图。

```mermaid
sequenceDiagram
  actor User as 用户
  participant Ext as 扩展
  participant Widget as 麦克风
  participant Offscreen as offscreen
  participant SW as service worker
  participant Panel as 侧边栏
  participant Page as pricing.html
  participant Worker as Cloudflare Worker
  participant D1 as D1
  participant Groq as Groq
  participant Paddle as Paddle

  Note over Ext: 安装完成
  Ext->>Ext: 生成安装编号，打开麦克风设置页
  Note over Ext: 不请求 /v1/status
  User->>Ext: 允许麦克风

  User->>Widget: 点麦克风并再次点停止
  Widget->>Offscreen: 音频
  Offscreen->>SW: 音频
  SW->>Worker: POST /v1/transcribe
  Worker->>D1: 剩余秒数、该安装今日用量、该 IP 今日免费用量
  alt 已是 Pro，且今日已满 3 小时
    Worker-->>SW: 429，不调用 Groq
  else 已是 Pro
    Worker->>Groq: 转写
    Groq-->>Worker: 文字和音频时长
    Note over Worker: 不增加 used_seconds
    Worker-->>SW: 文字
    SW-->>Widget: 写入输入框
  else 剩余秒数是 0
    Worker-->>SW: 402
    SW->>Panel: 打开侧边栏
    Note over Panel: You've used your 30 free minutes，以及 Upgrade
  else 该 IP 今日免费已满 60 分钟
    Worker-->>SW: 429，不增加 used_seconds
  else 还有剩余
    Worker->>Groq: 转写
    Groq-->>Worker: 文字和音频时长
    Note over Worker: 秒数 = 时长向上取整，至少 1 秒
    Worker->>D1: used_seconds 加上这段秒数
    Note over Worker: 剩余秒数 = max(0, 1800 - used_seconds)
    Worker-->>SW: 文字和剩余秒数
    SW-->>Widget: 写入输入框
    Panel-->>User: 打开侧边栏时显示剩余分钟
  end

  User->>Widget: 额度用完后再点麦克风
  Widget->>SW: 请求开始录音
  SW->>Panel: 不录音，打开侧边栏
  Note over Panel: You've used your 30 free minutes，以及 Upgrade
  User->>Panel: 点 Upgrade
  Panel->>Page: 打开 pricing.html，地址带安装编号
  User->>Page: 点一个方案
  Page->>Worker: POST /v1/checkout
  Worker->>Paddle: POST /transactions
  Paddle-->>Page: 结账页
  alt 付款被拒绝或关掉结账页
    Note over Worker: 没有 transaction.completed，不改 Pro
    Panel-->>User: 仍是免费额度或付费墙
  else 付款成功
    Paddle->>Worker: POST transaction.completed
    Note over Worker: 签名通过后改为 Pro
    Note over Panel: 成功画面不改侧边栏
    Panel->>Worker: 再次打开或轮询时 GET /v1/status
    Worker-->>Panel: 已是 Pro
    Panel-->>User: 显示 SayEase Pro
  end

  User->>Widget: Pro 之后再录音
  Widget->>Offscreen: 音频
  Offscreen->>SW: 音频
  SW->>Worker: POST /v1/transcribe
  Worker->>Groq: 转写
  Groq-->>Worker: 文字和音频时长
  Note over Worker,D1: 不增加 used_seconds
  Worker-->>SW: 文字
  SW-->>Widget: 写入输入框
```

开始录音时只要剩余秒数还大于 0，这一整段都会转写并计费，结束后剩余可以变成 0。侧边栏把剩余秒数换算成分钟。定价页只显示已用时长，不参与放行。点 Upgrade 之后，侧边栏每 5 秒查询一次状态，持续 15 分钟。

**价格（和 Voicy 相同）：** 月付 $8.49，年付 $82，终身 $260。

**付费流程**

收款方定为 Paddle，由它向海外买家收款并处理销售税。Chrome 商店不代收这笔钱。扩展里没有登录，买家身份是安装编号。

```mermaid
sequenceDiagram
  actor User as 用户
  participant Ext as 扩展
  participant Store as chrome.storage.local
  participant Panel as 侧边栏
  participant Page as pricing.html
  participant Worker as Cloudflare Worker
  participant D1 as D1
  participant Paddle as Paddle

  Note over Ext: 第一次运行
  Ext->>Ext: crypto.getRandomValues 生成 32 字节密钥
  Ext->>Store: 保存安装编号和原始密钥
  Ext->>Worker: 首次 GET /v1/status（编号、请求头里的密钥）
  Worker->>Worker: 计算 SHA-256
  Worker->>D1: 只保存哈希，并绑定这个安装编号

  User->>Panel: 点 Upgrade 或 See plans
  Panel->>Page: 打开扩展页，只带安装编号
  Note over Page: 密钥从 chrome.storage.local 读取，不放进网址
  User->>Page: 点一个方案
  Page->>Worker: POST /v1/checkout（方案、编号、请求头里的密钥）
  Worker->>Worker: 再算 SHA-256，与 D1 中的哈希比对
  alt 密钥不对或尚未登记
    Worker-->>Page: 拒绝
  else 这个安装和方案已有未付款结账
    D1-->>Worker: 原来的结账地址
    Worker-->>Page: 原来的结账地址
  else 计数已超限
    Worker-->>Page: 拒绝
  else 哈希通过，且没有可复用的结账
    Worker->>Paddle: POST /transactions（价格编号、安装编号、API key）
    Note over Worker,Paddle: Paddle 不接受调用方的幂等键。是否重复由 D1 决定
    Paddle-->>Worker: 结账地址
    Worker->>D1: 记下这笔未付款交易
    Worker-->>Page: 结账地址 /checkout?_ptxn=
  end
  Page->>Worker: 打开结账页
  Note over Worker: 这个网页加载 Paddle.js。client token 是公开的
  Page->>Paddle: 卡号只到 Paddle
  alt 付款成功
    Paddle->>Worker: POST transaction.completed（签名、安装编号）
    Note over Worker: 通知密钥核对通过，改为 Pro
    Panel->>Worker: GET /v1/status
    Worker-->>Panel: 已是 Pro
    Panel-->>User: 显示 SayEase Pro
  else 卡被拒或首次扣款失败
    Paddle->>Worker: POST transaction.payment_failed
    Note over Worker: 签名通过，仍不改为 Pro
    Panel->>Worker: GET /v1/status
    Worker-->>Panel: 仍未付费
    Panel-->>User: 仍显示免费额度或付费墙
  else 用户关掉结账页
    Note over Paddle,Worker: 没有 completed，不改状态
    Panel-->>User: 状态不变
  else 签名对不上或没有签名
    Paddle->>Worker: POST 通知
    Worker-->>Paddle: 拒绝
    Note over Worker: 不改付费状态
  end

  opt 用户取消订阅
    Paddle->>Worker: POST subscription.canceled
    Note over Worker: 周期末才发送。签名通过后收回 Pro
    Panel->>Worker: GET /v1/status
    Worker-->>Panel: 已收回
  end
```

1. 扩展第一次运行时用 `crypto.getRandomValues` 生成 32 字节密钥，和安装编号一起放进 `chrome.storage.local`。首次 `GET /v1/status` 把密钥放在请求头里交给 Worker。Worker 只把 SHA-256 写入 D1，并绑定这个安装编号。之后同一编号再换密钥就拒绝。卸载扩展或清除扩展数据后，编号和密钥一起消失，服务器上的哈希不能把它们还原出来。
2. 侧边栏点 Upgrade 或 See plans，打开扩展自己的 `pricing.html`。地址里只有安装编号。页面上是月付 $8.49、年付 $82、终身 $260。密钥由定价页从 `chrome.storage.local` 读取。
3. 点某个方案后，页面请求 `POST /v1/checkout`，请求头里带密钥，网址里不带。Worker 重新计算 SHA-256，和 D1 里的哈希用固定时间比较。对不上就拒绝。通过之后先看限流计数，再看这个安装和这个方案有没有还能打开的未付款结账。有就返回原来的地址。没有才用 API key 向 Paddle 创建交易，把安装编号写进订单，并把结账地址记到 D1。Paddle 不接受调用方提供的幂等键，所以重复与否由 D1 决定，不由 Paddle 决定。
4. 页面打开该结账地址。地址是 Worker 上的 `/checkout?_ptxn=`。这个普通网页用公开的 client token 加载 Paddle.js，再打开 Paddle 结账。扩展包里不包含这段远程脚本。卡号只交给 Paddle。Worker 不接收卡号。
5. 打开结账时 Paddle 会发 `transaction.created` 和多次 `transaction.updated`。这些通知不改 Pro。
6. 只有 `transaction.completed` 且签名核对通过，才把这个安装编号标成 Pro。月付和年付写到期时间，终身不写到期时间。`transaction.paid` 只表示钱已扣到，订阅编号可能还没写上，不在这一步改 Pro。
7. 卡被拒、首次扣款失败、用户关掉结账页，或通知签名对不上：安装编号保持未付费。侧边栏继续显示免费额度；额度用完则仍是付费墙。
8. 侧边栏在打开定价页后每 5 秒查询一次 `GET /v1/status`，持续 15 分钟。成功则显示 SayEase Pro。
9. 用户不满意时取消订阅，不提供退款。取消用 `effective_from: next_billing_period`。`subscription.canceled` 在已付周期结束时才到达，签名通过后 Worker 收回 Pro。已用免费秒数不恢复。
10. 已经是 Pro 的月付或年付，到期续费扣款失败并收到 `subscription.past_due` 时，Worker 收回 Pro，并向该安装保存的邮箱发送续费通知。首次结账的 `transaction.payment_failed` 不收回 Pro。这个行为还没写进代码；现在的代码忽略 `subscription.past_due`。
11. 用户主动停止续费由 SayEase 代为调用 Paddle，不让用户自己去 Paddle 操作。预留 `POST /v1/subscription/cancel`：用该安装的订阅编号调用 Paddle，`effective_from` 为 `next_billing_period`。调用后在 `subscription.canceled` 到达前保持 Pro。`subscription.updated` 里若已安排到期取消，记下生效时间。扩展里先不放这个按钮。
12. SayEase 不在安装、录音或定价页向用户要邮箱。Paddle 结账页会收集。`transaction.completed` 带回客户对象时写入其中的邮箱；通知里只有客户编号时，Worker 再用 API key 读取该客户并写入。免费安装不收集邮箱。这个地址用于续费通知，以及之后和用户的联系。更换付款卡仍由 SayEase 打开 Paddle 托管页面。线上数据库还要先加上 `email` 列，Worker 部署后才会写入。

创建结账有三条约定。安装密钥、限流和结账复用都还没写进代码；现在的 `POST /v1/checkout` 只检查安装编号是不是 UUID、方案是不是这三档之一。

| 约定 | 规则 |
|---|---|
| 安装密钥 | 32 字节随机数加 SHA-256。原始密钥只在扩展本地。只走 HTTPS 请求头，不进网址、日志或截图。对不上或未登记就拒绝 |
| 限流 | 按安装编号和 IP 在 D1 计数，超出就拒绝。Free 方案的 WAF 规则只按 IP、窗口 10 秒；Worker 限流绑定只有 10 秒或 60 秒，且按机房分开计。按小时的次数用 D1 自己记 |
| 结账复用 | 同一安装、同一方案已有还能打开的未付款结账时，返回原地址，不再向 Paddle 创建。Paddle 不接受幂等键 |

API key 只放在 Worker，用来创建交易。Sandbox 通知目的地已经指向 Worker 的 `/v1/webhooks/paddle`。通知密钥在 Worker 密钥里，不进仓库。结账页用公开的 client token。

| 密钥 | 放在哪里 | 用途 |
|---|---|---|
| 安装密钥，32 字节随机数 | 原始值只在 `chrome.storage.local`。D1 只存 SHA-256 | 证明 `POST /v1/checkout` 来自这个安装。还没实现 |
| API key | 只放 Worker 密钥 | 创建带安装编号的 Paddle 交易，换回结账地址 |
| Client token，以 `test_` 开头 | Worker 的结账网页 | 公开。结账页用它加载 Paddle.js，不是付款通知 |
| 通知密钥，以 `pdl_ntfset_` 开头 | 只放 Worker 密钥 | 核对 Paddle 发来的付款通知 |

Sandbox 商品 `pro_01m86a90708x6sj1rr253v1rbq`。价格：月付 `pri_01m86a90a6my66bcz5j2t0yjj8`，年付 `pri_01m86a90ddea7rtzg4k0916wpm`，终身 `pri_01m86a90gg7w4qykfaynh7gb28`。这些是测试环境的编号。Live 要另建，并先通过 Paddle 的身份和网站审核。

**服务端：** 一个 Cloudflare Worker，代码在 `sayease/server`。

| 接口 | 作用 |
|---|---|
| `GET /v1/status` | 按安装编号返回免费额度、已用时长、是否付费 |
| `POST /v1/checkout` | 核对安装密钥哈希，检查限流，能复用就返回原结账地址，否则用 API key 向 Paddle 创建交易。密钥、限流和复用还没实现 |
| `POST /v1/transcribe` | 收音频，检查额度，用我们的 Groq key 转写，记用量，返回文字和最新额度 |
| `POST /v1/license` | 代码里有这个接口，仍是旧收款方。重装后如何恢复 Pro 还没定 |
| `POST /v1/subscription/cancel` | 预留。代用户安排到期取消，扩展里不提供入口。还没实现 |
| 付款通知 | 约定由 Paddle 通知 Worker，用通知密钥核对。`subscription.past_due` 收回已有 Pro 并通知邮箱，还没实现。现有代码里的旧路径不上线 |

- 数据放 Cloudflare D1：安装编号、安装密钥的 SHA-256、已用秒数、付费状态和到期时间、付费用户邮箱、许可证码、未付款结账。按 IP 计数时只存 IP 的哈希，不存原始 IP，也不存安装密钥原文。邮箱字段还没建。
- 音频只转发，不落盘，不记日志。转写文字不经过数据库，只返回给扩展。
- Groq key 和以后收款方的签名密钥都放在 Worker 的密钥配置里，不进代码仓库，不进安装包。

**扩展的变化**

- 去掉用户自己填 Groq key 的入口。所有转写都走我们的服务端。
- 选项页只剩“允许麦克风”。安装后自动打开一次。
- 扩展不再直接访问 `api.groq.com`，改成只访问我们服务端的域名。

**还没定、上线前要补的：** 服务端的正式域名，反馈邮箱和自我介绍文字，隐私政策的 Gist 链接。收款方定为 Paddle Sandbox。付款通知还没接上之前，不能把带付费墙的包提交商店。

## 6. MVP 可行性评估

| 维度 | 判断 | 依据 | 还没验证的 |
|---|---|---|---|
| 做得出来 | 可行 | 未打包的 MV3 扩展加上 service worker 直连 Groq。不需要服务端，不需要商店账号 | 第一天确认 webm 能被 Groq 接受。不行就在扩展里转成 wav |
| 速度 | **未知** | 没有实测。Groq 公布 Turbo 的实时倍率约 216 倍，排队和上传另计 | E0 |
| 准确度 | **未知** | Groq 公布 Turbo 词错误率约 12%，那是他们的测试集 | 我们自己的 30 段 |
| 和系统听写比 | **最大风险** | PC 上 Win+H 和 Mac 听写已经免费，而且能打进浏览器。手机上 iPhone 听写和 Gboard 也已经免费 | E0 先比 PC。手机对比只有 PC 赢了才做 |
| 成本 | 可行 | 验证用免费档。30 段远低于每天 8 小时的额度 | 免费档以后会不会改 |
| 服务端 | 验证期不需要 | 见第 5.5 节。公开分发、代付、额度才需要 | |
| 复制到其他端 | 只复制 `transcribe(blob)` | 内容脚本、权限、插入方式都不能直接搬到 iOS 或 Electron | 桌面端要另写粘贴适配 |
| 隐私 | 可管理 | 音频到 Groq，文本留在本机。测试句用虚构人名。Groq 文档写默认不把 API 数据用于训练，控制台可以开零保留 | 选项页写一句“音频会发给 Groq” |

**综合判断：**可以开始做扩展。价值上的止损线不变：关键项错误数必须不到系统听写的一半。手机两端在这场对比之前不投入。

## 7. 形态演进

| 阶段 | 形态 | 进入条件 | 新增 | 仍然不做 |
|---|---|---|---|---|
| V0 | Chrome 弹窗 | 现在。代码在 `sayease/chrome`，加载 `dist` | 点一下录音、Groq、大字、本地保存、和 Win+H 或 Mac 听写对比。1.1.0 起弹窗由侧边栏取代，弹窗里的 Win+H 对比工具一起删除，E0 对比改用侧边栏的 Start Recording 加手动记录 | 插入网页、服务端、手机 |
| V1 | 同一个扩展，写入普通输入框。商店“不公开”上架，名称 SayEase | E0 通过。2026-11-15 决定先上架给测试者，E0 照做，结果不过仍按“停止”处理 | 第 5.7 节的流程：聚焦出圆点、悬停展开、点一下录、再点一下写入。`insertText` 进 `input` / `textarea`。常用名提示 | Gmail、Docs、快捷键 |
| V1.1 | 同一个扩展加侧边栏设置、转发服务端、30 分钟免费和付费 | 2026-11-15 决定。2026-11-18：免费额度和侧边栏可以做；收款服务未定，付费不能上线 | 第 5.8 节：点图标开侧边栏，不登录送额度。付费要另接收款服务，选定后再写结账和恢复付费的方式 | 账号、团队版、跨设备同步 |
| V2 | 桌面 | V1 有人连续用，并且要在浏览器外面写 | 同一个 `transcribe()`，插入改成剪贴板粘贴。仍是点一下开始、再点一下结束 | 全局按住说话 |
| V3 | 手机 | 单独一场对比赢过 iPhone 听写和 Gboard，并且访谈里有人要 | 再决定键盘还是分享。iOS 键盘不能直接录音（第 3.4 节） | 在对比完成前写任何手机代码 |
| 停止 | | E0 和系统听写差不多 | 不换端。换端不会变准 | |

这个顺序和 Voicy 的上线顺序相同：先 Chrome。和上一版文档相反，上一版把手机放在前面。改回来是因为手机上的免费平替已经覆盖了“有输入框就能转写”，而 Chrome 是不建服务端就能测准不准的最轻载体。

付费不进 V0 和 V1。Groq 免费档够验证。公开给陌生人用、并且用我们的 key 时，才加一个只做转发的服务端。**2026-11-15 改为：** V1.1 就加转发服务端和付费，30 分钟免费，用完付费（第 5.8 节）。

## 8. 快速验证方案

原则：扩展弹窗就是实验台，不另写脚本，也不先做插入。通过线是提案，做完不改线。

| 实验 | 周期 | 要回答的问题 |
|---|---|---|
| E0 弹窗对系统听写 | 1 到 2 天，Groq 免费档 | 我们比 Win+H 或 Mac 听写更准吗？出字够快吗？ |
| E1 写入普通输入框 | E0 通过后 1 天 | 点停止之后，字能不能出现在一个普通文本框里？ |
| E2 访谈 | 和 E0 并行，10 场左右 | 电脑前的人是不是真的嫌系统听写不准？说什么语言？ |
| E3 两周自己人使用 | 商店“不公开”链接发给 5 个人 | 第二周还开不开？ |

### E0

录音 30 段，虚构人名和时间，不要真实个人信息。10 段短句，10 段含人名、时间、数字，5 段有电视或厨房噪声，5 段说得慢、中间停顿长。至少 5 位说话者。先用开发者自己的 10 段看链路通不通，30 段是通过线，不能用 10 段代替。

每一段做两份结果：

1. 扩展：点一下开始，点一下结束，Groq Turbo，记下秒数
2. 同一台电脑的 Win+H 或 Mac 听写，把字打进记事本

人名不过，只把模型换成 Groq `whisper-large-v3`，同一批音频再跑一次。两档都不过，再用 `gpt-transcribe` 跑一次，费用不到 $1。三次都和系统听写差不多，停止。

- **通过：**第 5.1 节的速度、标点、忠实都满足，关键项错误数不到系统听写的一半
- **止损：**错误数接近。不开始 E1，不做桌面，不做手机

手机对照不在 E0 里。只有 E0 通过、而且 E2 里有人明确说手机上的系统听写不够用，才另录 30 段去比 iPhone 听写和 Gboard。那场比输了，手机永久放下。

### E1

在一个普通网页的 `textarea` 里，点停止后文字出现在光标处。用点一下，不用按住。按第 5.7 节的流程走：聚焦出圆点，悬停展开，点麦克风录，再点一次写入。

- **通过：**10 次里至少 9 次插进文本框，不需要用户复制。写入后光标在新文字末尾，已有文字不被覆盖，网站收到 `input` 事件
- **止损：**普通文本框都插不进。先修插入，不碰 Gmail

### E2

问电脑前写邮件的人：用不用 Win+H 或 Mac 听写，哪里不行，愿不愿意装一个扩展。不要在访谈里演示产品。

- **通过：**至少 5 个人说系统听写的标点或人名经常错，并愿意装
- **止损：**大多数人说系统听写够用。E0 即使技术上赢了，也先不要加功能

### E3

把商店的“不公开”链接发给 5 个人，他们用自己的 Groq key，或者一把只用于这次测试、用完就作废的 key。第二周至少 3 个人还有 3 天以上使用，才考虑 V2 桌面。没有就停在 V1，不复制到其他端。

## 9. 迭代节奏与决策规则

| 时间 | 做什么 | 决策 |
|---|---|---|
| 第 1 天 | 弹窗加 Groq，开发者自己说 10 句，对 Win+H 或 Mac 听写 | 链路通不通。不通不进入 30 段 |
| 第 2 到 3 天 | 30 段 E0 | 继续、换模型，或停止 |
| E0 通过后的 1 天 | E1，普通文本框 | 插入值不值得做 |
| 同一周 | E2 | 有没有人在意这个差异 |
| 之后两周 | E3 | 要不要做桌面 |

调优一次只改一个变量，用同一批 30 段重测。

准确度顺序：Turbo → 同一家的 large-v3 → 常用名提示 → `gpt-transcribe` 一次。不要同时改模型又改提示词。

速度顺序：单声道、减小文件 → 确认请求发在 service worker 而不是内容脚本 → 仍然超过 8 秒就记下来，不换实时模型。实时流更贵，而且 Groq 的 Whisper 接口没有流式。3 秒是提案，测完用实测数字改第 5.1 节，不在测前放宽。

复制到其他端的做法：`transcribe(blob)` 不引用 `chrome.*`。Chrome 的适配只有三件：录音、把 key 从 `chrome.storage.local` 读出来、把文字插入页面。桌面端以后换掉这三件，函数不动。手机如果重开，也是换这三件，不从内容脚本改。

## 10. 风险与未验证项

| 风险 | 严重度 | 状态 | 对应 |
|---|---|---|---|
| Win+H 或 Mac 听写已经够准 | 最高 | 未测 | E0 |
| 手机系统听写已经覆盖“有输入框就能转” | 最高 | 产品上先放弃这两端。准确度差距未测 | 只有 E0 赢了才另测 |
| API key 放在扩展本地仍可能被本机其他扩展或解包看到 | 高 | 验证期接受。只用于测试者自己的 key，不打进仓库，也不写进文档。选项页的 key 输入框用密码框遮住 | “公开”可见性或用我们的 key 之前改服务端转发。1.1.0 已改：扩展里不再有 key |
| 商店审核拒绝或拖慢 | 中 | 所有网站注入内容脚本（`<all_urls>`）会触发更严格的审核。审核员要 Groq key 才能测 | 第 11 节：写清权限理由，给审核员一把专用 key，审核完作废 |
| 名称和竞品撞名 | 中 | 已规避：不用 Voicy，改名 SayEase | 第 11 节 |
| 免费额度被重装刷取，转写费用失控 | 高 | 1.1.0 起我们付转写费。安装编号重装就变 | 按 IP 每天 60 分钟免费上限，付费用户每天 3 小时上限。Groq 每月消费上限只在 Developer 档，免费档不产生账单（第 5.5、5.8 节） |
| 服务端宕机或 Groq 限流，所有用户同时不能用 | 中 | 1.1.0 起所有转写都经过一个服务端和一个 Groq 组织。公开的 Developer 基础限额表对 Whisper Turbo 仍是每天 28800 秒，更高限额要向 Groq 申请，没有写成已拿到 | 转写失败时控件回到白色麦克风，不写入文字。限额以控制台为准 |
| 收不了款 | 高 | 2026-11-15 选定的收款服务已不能新开，文档已删掉该方案。替代的一家还没选定，也还没核实它是否接受我们的注册地 | 第 5.8 节。选定之前不提交带付费的商店条目 |
| 克隆竞品界面引发投诉 | 低 | 只照布局和交互，logo、名字、文案全部换成 SayEase | 第 5.8 节 |
| Groq 免费档以后取消或收紧 | 中 | 2026-10-29 仍在。文档写明免信用卡 | 取消后用同一请求形状换接口 |
| 速度达不到 3 秒 | 中 | 未测 | E0。不因此改去手机 |
| 画像其实是手机用户，电脑扩展没人装 | 中 | 假设 | E2 |
| 测试音频里出现真实药名、地址 | 中 | 规定用虚构信息 | E0 的录音说明 |
| iOS 键盘不能直接录音 | 低 | 已核实。手机搁置后这条暂时不影响 | 第 3.4 节 |
| 在网页里录音时每个网站各弹一次麦克风授权，或被站点禁用 | 中 | V1 的设计已避开：录音放 offscreen 文档 | 第 5.7 节，E1 |
| Voicy 的收入和用户数是创始人口述 | 低 | 不作为目标 | |

## 11. 发布上线（Chrome 应用商店）

**当前状态：** 操作步骤以 `release.md` 为准。扩展 1.1.2 可以打包。转发服务端已部署到 `https://sayease-api.sayease-jxs.workers.dev`。商店条目还没建，收款方也还没选定。选定之前不要把带付费墙的包提交审核。

| 项 | 决定 |
|---|---|
| 商店名称 | SayEase |
| 可见性 | 不公开（Unlisted）。搜索不到，拿到链接才能装 |
| 价格和地区 | 安装免费。应用内购买的价格仍是月付 $8.49、年付 $82、终身 $260，收款方未定。定了之后再勾“含应用内购买” |
| 分类和语言 | Productivity > Tools，英语 |
| 隐私政策 | `chrome/store/privacy-policy.md` 发成公开 GitHub Gist，填 Gist 链接 |
| 转写 | 1.0.0：每个用户自己的 Groq key。**1.1.0 起：** 走我们的服务端，30 分钟免费，用完付费，不登录（第 5.8 节） |

**文件位置（都在 `sayease/chrome`）**

| 用途 | 文件 |
|---|---|
| 安装包 | `release/sayease-<版本>.zip`，用 `npm run package` 生成。会先跑单元测试，按 `config.release.json` 构建，里面还有占位值或本地地址就拒绝打包 |
| 正式配置 | `config.release.json`：服务端地址（必须 https）、反馈邮箱、隐私政策链接。本地开发用 `config.dev.json` |
| 商店文案、单一用途、权限理由、数据披露、审核说明 | `store/listing.md`，逐段复制到后台对应栏目 |
| 隐私政策 | `store/privacy-policy.md` |
| 商店图标 128×128 | `static/icons/icon128.png`，用 `scripts/make-icons.ps1` 生成 |
| 截图 1280×800 四张 | `store/screenshot-1-open.png` 到 `screenshot-4-panel.png`，由 `npm run e2e:extension` 自动截取。`panel-*.png` 是侧边栏单独截图，给自己看，不上传 |
| 小宣传图 440×280 | `store/promo-small-440x280.png` |
| 本地 Groq key（只给本地服务端和测试用） | `.env.local`，已被 `.gitignore` 忽略，不进仓库，不进安装包 |
| 服务端 | `sayease/server`：Cloudflare Worker 代码、`schema.sql`、`wrangler.toml`。`npm test` 跑 25 个单元测试，`npm run local` 起一个内存版本地服务端 |

### 11.1 发布前检查（每个版本都做）

1. 改 `static/manifest.json` 的 `version`，比上一次上传的大。
2. 服务端：在 `server` 目录 `npm test`，25 个单元测试，覆盖额度、按 IP 上限、付费用户上限、Groq 失败不计费、webhook 签名、终身和订阅、许可证码。
3. 扩展：在 `chrome` 目录 `npm test`，16 个单元测试。
4. `npm run e2e:widget`：46 项控件检查，用假的后台，覆盖第 5.7 节的每个状态、写入、textarea、email 框、密码框、关闭、失焦、贴边、离开页面、齿轮打开侧边栏、按网站关闭。
5. `npm run e2e:extension`：38 项真实扩展测试。自动起本地服务端，用 Chrome for Testing 加载 `dist`，用 Windows 语音合成的一句话当麦克风输入，真的调用 Groq。覆盖安装后打开麦克风页、生成安装编号、齿轮打开真正的侧边栏、侧边栏显示剩余分钟和当前网站、悬停展开、点击变红、浅灰转写、写入和光标、服务端计时、按网站开关、侧边栏录音、额度用完后的付费墙和三档价格、额度用完不再录音、价格按钮带安装编号打开结账页、付款 webhook 后不刷新就变成 Pro。同时重新截商店截图。需要 `.env.local` 里有 `GROQ_API_KEY`。
6. 看一遍四张截图，确认没有露出 key 或个人信息。
7. `npm run package`，得到 zip。
8. 自己在 Chrome 里加载 `dist`（`npm run e2e` 会同时起本地服务端），在 Bing 或 Google 上说一句，确认能写入。

### 11.2 第一次上架

1. **确认开发者账号。** 用打算长期持有这个扩展的 Google 账号打开 [Chrome Web Store 开发者后台](https://chrome.google.com/webstore/devconsole)。
   - 直接看到后台和“New item”按钮，说明已经注册。
   - 看到注册页，就要接受开发者协议，付一次性的 $5 注册费，并验证联系邮箱。账号要开两步验证。
   - 在 Account 里填发布者名称（Publisher name）和联系邮箱。邮箱会显示给用户。
2. **Groq。** 先不要为了上架去升级。免费档不绑卡、不产生账单，E0 和少量测试者够用（第 5.5 节）。只有决定用我们的一把 key 给陌生人转写时才升级到 Developer：升级本身不预收费，按 $0.04/小时出账单，单次不足 10 秒按 10 秒计；然后到 Settings → Billing → Limits 设每月消费上限。这个上限是付费档才有的功能，到了上限后 Groq 拒绝新请求。升级后的具体速率以控制台 Limits 页为准，公开文档没有给出一份高于基础表的 Whisper 数字。新建一把只给服务端用的 key。
3. **收款服务。** 还没选定，这一步不能做。要向用户收第 5.8 节的三档价格，就必须另接一家，并先确认它接受我们的注册地。现在的扩展在额度用完后仍会打开付费墙，点价格会打开一个不能收款的占位链接。这次只改了文档，没有改这段代码。给测试者用之前，要么先接上真正的收款服务，要么先去掉这个占位链接。
4. **部署服务端。** 在 `server` 目录：
   - `npx wrangler login` 登录 Cloudflare（免费账号即可）。
   - `npx wrangler d1 create sayease`，把输出的 `database_id` 填进 `wrangler.toml`，再 `npm run db:remote` 建表。
   - 结账链接先留空。收款服务选定后再填，不要填已经作废的那一家。
   - 用 `npx wrangler secret put` 设 `GROQ_API_KEY` 和 `IP_SALT`。收款用的签名密钥等选定后再设。密钥只放这里，不写进任何文件。
   - `npm run deploy`，记下 `https://sayease-api.<子域>.workers.dev`。
   - 浏览器打开 `<服务端地址>/v1/status` 应该返回 `bad_install_id`，说明服务在线。这只说明转写服务在，不说明能收款。
5. **发隐私政策。** 把 `store/privacy-policy.md` 里的 `CONTACT_EMAIL` 换成联系邮箱，然后在 [gist.github.com](https://gist.github.com) 新建一个 **public** Gist，文件名用 `sayease-privacy-policy.md`，复制 Gist 链接。
6. **打包。** 收款方还没定，这一步先不做。定了之后，把服务端地址、联系邮箱、Gist 链接填进 `chrome/config.release.json`，`npm run package`。再用该收款方的测试付款走一遍，确认侧边栏变成 Pro。
7. **新建条目。** 第 3 步和第 6 步完成之前不做。完成后台点 “New item”，上传 zip。
8. **Store listing 页。** 按 `store/listing.md` 填描述、分类、语言。上传商店图标、四张截图、小宣传图。主页和支持链接可以空着。
9. **Privacy 页。** 照 `store/listing.md` 填：
   - 单一用途说明。
   - 五项权限各自的理由：`storage`、`offscreen`、`sidePanel`、服务端地址、所有网站的内容脚本。文案里的 `SERVER_HOST` 换成服务端域名。
   - 远程代码选“不使用”。
   - 数据使用：只勾“个人通讯”（用户主动录的语音经服务端发给 Groq，不保存）。三条承诺都勾上。
   - 填隐私政策的 Gist 链接。
10. **Distribution 页。** 收款方接上之后选“含应用内购买”。可见性选 **Unlisted**，地区选全部。
11. **Test instructions 页。** 审核员不需要 Groq key，装上就有 30 分钟。付费状态用收款方提供的测试许可证码，填进 `store/listing.md` 的 `REVIEW_LICENSE_KEY`。现在还没有这个码。
12. **提交审核。** 点 “Submit for review”。可以选择通过后自动发布，或者通过后手动发布。所有网站的内容脚本会触发更严格的审核，通常要几天，最长可能几周。状态和拒绝原因会发到联系邮箱。
13. **发布后。** 条目页的链接就是安装链接。发给 E3 的 5 个测试者。测试者装上后点一次“允许麦克风”就能用，不用填任何东西。

### 11.3 更新版本

1. 改代码，按第 11.1 节做完检查，`version` 加一。
2. 后台打开 SayEase 条目，Package 页上传新的 zip，提交审核。
3. 通过后，已安装的用户会在几小时内自动更新，不用重新装。
4. 新版本需要新权限时，Chrome 会先停用扩展，等用户同意。尽量不加权限。

### 11.4 被拒绝时

| 常见原因 | 怎么改 |
|---|---|
| 权限过宽，说明不清 | 重写 `store/listing.md` 里那条权限理由。内容脚本只在用户聚焦的输入框旁边显示麦克风，不读页面内容 |
| 审核员无法测试 | 检查服务端是否在线（`/v1/status`），审核用的许可证码是否还有效，步骤是否能照做 |
| 付费说明不清 | 描述里写明免费 30 分钟和三档价格，Distribution 页勾“含应用内购买” |
| 隐私政策和实际行为不一致 | 改代码或改政策，两边说的必须一样 |
| 名称、图标或描述有误导 | 不出现其他产品的名字。描述只写已经能做的事，比如不说支持 Gmail 正文 |
