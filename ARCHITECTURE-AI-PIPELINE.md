# SayEase 跨端语音与 AI 场景流水线架构方案（Desktop / Chrome / Mobile）

> **目标对齐**：构建一个 **体验优先、快（< 1s 端到端）、准（高识别率 + 数字/实体忠实 + 词典精确命中）、强上下文感知（邮件 / 总结 / TodoList / 聊天 / 代码 / 屏幕与光标语境）、丝滑（零配置无感体验）** 的跨端语音输入应用。**不对桌面端安装包体积设硬上限**（如 Typeless 约 200 MB），一切架构与模型选择以超越竞品的用户体验为第一目标。
> **适用范围**：Windows / macOS 桌面端、Chrome 扩展、未来 iOS / Android 移动端，以及统一的云端 AI 网关 `sayease-api`。

---

## 1. 核心术语表（Terms & Glossary）

为避免跨端与算法讨论中出现概念偏差，本文档与后续代码统一采用以下定义：

| 术语（Term） | 英文全称 | 准确解释（结合 SayEase 业务语境） |
| :--- | :--- | :--- |
| **ASR** | Automatic Speech Recognition（自动语音识别） | 流水线**第一步**：只负责把“声音波形”转成“原始逐字稿文字”（例如把录音转成 `"um hi alex move meeting to 9 wait 9 30"`）。它不擅长理解语义排版或自我纠正。 |
| **LLM** | Large Language Model（大语言模型） | 流水线**第二步**：接收 ASR 产出的原始文字，负责去口头词（um/uh/呃）、修同音错字、处理中途改口（自我纠正），并按目标场景排版（邮件分段、TodoList、摘要总结等）。 |
| **Pipeline** | Speech-to-Text Pipeline（端到端流水线） | 从录音开始到文字粘贴完成的完整链路：`音频采集 → ASR 识别 → 场景路由 → LLM 整理 → 词典精确校验 → 文本插入`。 |
| **Cloud Full** | 全云端模式（Cloud ASR + Cloud LLM） | 音频上传至云端 `sayease-api`，由云端依次完成 ASR 和 LLM 整理并返回最终文字。客户端极轻、准确度最高、5 端体验完全一致。 |
| **Hybrid Fast** | 混合模式（Local ASR + Cloud LLM） | 第一步 ASR 在用户设备**本地**完成，只把几十字节的原始文字发给云端 `/v1/format` 做 LLM 场景整理。可省音频上传耗时与云端 ASR 成本，但要求设备本地存放 ASR 模型。 |
| **Local Only** | 纯本地模式（Local ASR + 本地规则/小模型） | 音频与文本完全不出设备，零网络依赖、隐私等级最高；但受限于本机算力与包体，难以同时做到“小包体 + 高精度多语种 + 强场景排版”。 |
| **Profile** | 模型与参数配置档案 | 一份声明式 JSON/环境变量配置，完整定义当前启用哪套组合：`运行模式 + ASR 供应商/模型/参数 + LLM 供应商/模型/参数 + 场景 Prompt 策略`。开发改配置即可切换，无需改业务代码。 |
| **Provider Adapter** | 供应商适配器 | 屏蔽不同 AI 厂商接口差异的薄封装层（如 OpenAI-Compatible、Deepgram、Gemini、sherpa-onnx），使上层业务代码只面向统一接口编程。 |
| **Scene Routing** | 场景智能感知与路由 | 根据**当前输入上下文**（如邮件/聊天/代码/笔记软件类别）+ **显式语音指令**（如“帮我列个待办”“总结一下”），0ms 规则判定本次采用哪套排版模板，避免所有规则混在一条大 Prompt 里互相干扰。 |
| **Fast-Path** | 短句极速通道 | 当 ASR 输出非常短（如 < 6 词）、无口头词、无改口、且非特殊场景时，跳过 LLM 直接经由词典与标点规则返回，将端到端耗时压低至 ~400ms。 |
| **Streaming ASR** | 流式语音识别 | 用户**边说话边实时上传分片音频并持续识别**，而不是等说完一整段再一次性上传。松手停止录音的瞬间 ASR 已基本完成，可大幅压缩等待体感。 |
| **VAD** | Voice Activity Detection（语音活动检测） | 判断音频中哪些片段是人声、哪些是静音/噪声的算法。用于切除首尾静音减少无效上传、驱动静音提示、以及长录音自动分段。 |
| **Opus** | Opus Audio Codec（高压缩语音编码） | 专为语音设计的现代有损压缩编码（16kHz 语音 24kbps 下清晰度几乎无损，体积仅为未压缩 WAV 的 1/8–1/10），显著降低网络上传耗时，且全平台原生/轻量支持。 |
| **ApplyVocabulary** | 个人词典确定性校准 | 放在流水线最后一步的本地确定性规则：强制把个人词典中的词（如 `SayEase`、`Linear`、`Figma`）校正为精确大小写与拼写，防止模型偶发拼错，同时保留换行与标点。 |
| **Fallback** | 降级兜底机制 | 当首选路径不可用（如云端超时、429 限流或用户断网）时，自动无缝切换至备用供应商或本地引擎，保证用户说的话不丢失。 |
| **WER / CER** | Word Error Rate / Character Error Rate | 行业标准语音识别错误率指标：英文按词算 **WER**，中文按字算 **CER**，数值越低代表 ASR 越准确。 |
| **P50 / P95** | 50 分位 / 95 分位延迟 | 衡量响应速度的核心指标：**P50** 代表一半请求都能达到的常见体感速度；**P95** 代表最慢 5% 的长尾卡顿表现（决定“丝滑感”底线）。 |
| **LLM-as-Judge** | 大模型盲评打分器 | 在自动化 Benchmark 中，用固定高能力裁判模型按明确评分细则（邮件格式、Todo 结构、自我纠正、0 幻觉）给不同候选模型的输出打分，辅以程序化硬规则断言。 |
| **ZDR** | Zero Data Retention（零数据留存） | 云端处理完毕后立即在内存中丢弃音频和文本，不落盘、不用于模型训练，兼顾云端智能与用户隐私承诺。 |
| **COGS** | Cost of Goods Sold（单次调用成本） | 每次听写消耗的云端 API 费用（按每千分钟语音的 ASR + LLM 综合美元成本核算），直接决定免费额度与 Pro 定价毛利。 |
| **OOM** | Out of Memory（内存溢出闪退） | 移动端（尤其 iOS 自定义键盘扩展约 48–60 MB 硬上限）若加载数百 MB 本地模型会立刻触发系统强杀崩溃。 |

---

## 2. 现有方案 vs 新架构方案：客观对比与核心需求对齐校验

### 2.1 现有方案（v0.1.0）
- **链路**：客户端录音（未压缩 WAV） → 云端 `/v1/transcribe` → 写死 `Groq Whisper Large-v3-Turbo`（ASR） + 写死 `Groq openai/gpt-oss-20b`（LLM，带 thinking 推理开销） → 返回文本 → 客户端词典校准 + 粘贴。
- **问题**：
  1. 后端模型与参数写死在 `server/src/groq.ts`，切换供应商/模型/参数需改代码重部署；
  2. 桌面端只抽象了 ASR（`HybridRouter`），未抽象 LLM 与场景感知；
  3. 无自动化 Benchmark，换模型靠人工凭感觉试；
  4. 未压缩 WAV + 推理型 LLM 导致本机实测 P50 耗时 `1.1s–2.4s`，距离“< 1s 丝滑感”有明显优化空间。

### 2.2 两种关键路径的优缺点与核心需求冲突检查

在讨论是否引入 `hybrid_fast`（本地 ASR + 云端 LLM）时，必须严格对照 5 项核心需求逐项核验：

| 核心需求 | **Cloud Full（全云端：Cloud ASR + Cloud LLM）** | **Hybrid Fast（本地 ASR + Cloud LLM）** | **Local Only（纯本地）** |
| :--- | :--- | :--- | :--- |
| **1. 运行时占用与移动端限制** | **极佳**：低内存/低 CPU，iOS 键盘零 OOM 风险（桌面端不限制安装包体积） | **桌面可用 / 移动端受限**：桌面端可内置模型（不受安装包体积限制），但需控制常驻内存与风扇发热；iOS 键盘扩展有 48–60 MB 硬上限 | **桌面高占用**：本地 ASR + LLM 需 2–4 GB 活跃内存，影响普通笔记本续航与发热 |
| **2. 快速（< 1s）** | **优（经优化后极佳）**：Opus 压缩 + 非推理快 LLM + 短句 Fast-Path 可进 `0.6–0.9s`；未来升级 Streaming ASR 可进 `0.4s` | **极佳**：本地出字 ~150ms + 传几十字节文本给云端 ~250ms ≈ `0.4–0.6s` | **极佳（仅原始转写）**：本地 ~150–300ms，但无高质量排版 |
| **3. 准确（多语种/混说/口音）** | **极佳**：前沿云端 ASR（Whisper-v3-turbo / Nova-3 等）+ 词典提示词，中英混说/口音最强 | **较弱**：小本地模型中英混说和专有名词易错；ASR 听错关键实体后，云端 LLM 无法凭空救回 | **中**：仅特定语种强（如 Parakeet 英文），多语种短板明显 |
| **4. 体验丝滑 & 跨端一致（含移动端）** | **极佳**：Windows / macOS / Chrome / iOS / Android **100% 同一套云端引擎与体验**，iOS 键盘零 OOM 风险 | **冲突（移动端不可行）**：iOS 自定义键盘扩展仅 48–60 MB 内存上限，无法加载本地 ASR 模型；Android 低端机易发热掉电 | **冲突（移动端不可行）**：仅适合桌面离线或 ToB 政企隐私专版 |
| **5. 场景智能感知（邮件/总结/Todo）** | **极佳**：云端可随时切换最新最强快模型，统一维护各场景 Prompt | **极佳**：同享云端 LLM 场景能力（前提是 ASR 文本准确） | **弱**：仅靠规则无法完成总结、TodoList 与自然改写 |
| **单分钟成本（COGS）** | 较低（~$0.003–$0.006/min） | 极低（仅 LLM 文本费用，~$0.0005/min） | 零 API 成本 |

### 2.3 架构拍板结论（对齐核心需求，不走极端）

1. **桌面端取消安装包体积硬约束，一切以“准确度、上下文感知、速度”超越 Typeless 为第一目标**：
   - 桌面端可按需内置 Silero VAD、Opus 编码器、本地快速 ASR 模型等组件，只要 Benchmark 证明能提升端到端延迟、准确度或离线体验；
   - 默认主路线仍以高准确度、强上下文排版与跨端一致体验为核心，移动端（iOS/Android）继续采用云端优先以规避系统内存硬限制。
2. **在架构层保留 `cloud_full` / `hybrid_fast` / `local_only` 作为配置可选 Profile（由真实 Benchmark 决定默认档位）**：
   - 桌面端通过 `active_profile` 配置即可自由切换 `cloud_full` / `hybrid_fast` / `local_only`，用于：
     - 离线/弱网自动兜底；
     - 未来 ToB / 政企强隐私版本开关；
     - 在 Benchmark 中客观对比准确度、延迟与成本，拿真实数据说话。
3. **端到端做到 `< 0.6s–0.8s` 丝滑且准确率压过竞品**：
   - 端侧 Silero VAD 切静音 + 高保真音频编码（Opus/FLAC/16-bit PCM，避免 8-bit μ-law 失真）；
   - 流式 ASR（边说边识别）+ 非思考低延迟 LLM（消除 `gpt-oss-20b` thinking 延迟）+ 短句 Fast-Path；
   - 强上下文感知（应用/窗口语境 + 选中文本/光标前后文 + 个人词典实体偏置）。

---

## 3. 跨端统一目标架构（Desktop + Chrome + Mobile 共用）

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                    薄客户端层（5 端共享同一 HTTP 协议）                    │
│  Windows / macOS (Go) │ Chrome Ext (TS) │ iOS Keyboard │ Android Service │
│  • 音频采集 + Opus 压缩 + VAD                                            │
│  • 轻量场景感知：仅提取脱敏类别（email/chat/code/notes/default）            │
│  • 本地可选 Engine（仅 Desktop 启用 local/hybrid Profile 与离线 Fallback）  │
│  • 确定性收尾 ApplyVocabulary + 事务化粘贴                                 │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │ HTTPS (统一契约)
                                     │ POST /v1/transcribe  (音频 + 上下文 -> 成品文字)
                                     │ POST /v1/format      (纯文本 + 上下文 -> 成品文字)
                                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                  云端 AI 网关（server/src/ai/ · 配置驱动）                 │
│                                                                         │
│  1. Profile Resolver（配置解析器）                                        │
│     • profiles.json + wrangler 环境变量热切换 + Eval Header 临时指定       │
│                                                                         │
│  2. ASR Provider Layer（可任意插拔）                                      │
│     • openai-compat (Groq / OpenAI / Fireworks / SiliconFlow...)        │
│     • deepgram (Nova-3 / Streaming)                                     │
│                                                                         │
│  3. Scene Router（0ms 规则路由，防过度改写）                               │
│     • 轻适配（随 App 自动）：email / chat / code / default                 │
│     • 强改写（显式口令或用户菜单）：todolist / summary / shorter / my_style │
│     • Fast-Path：极短无口头词句子直接跳过 LLM                              │
│                                                                         │
│  4. LLM Provider Layer（可任意插拔）                                      │
│     • openai-compat (Groq / OpenRouter / DeepSeek / Qwen / OpenAI...)   │
│     • gemini (Gemini Flash / Flash-Lite)                                │
│                                                                         │
│  5. Observability（分阶段耗时观测）                                        │
│     • 返回 meta: { profile, scene, asr_ms, llm_ms, total_ms, models }    │
└─────────────────────────────────────────────────────────────────────────┘
```

### 移动端（iOS / Android）无缝复用要点
1. **零模型包袱**：iOS 键盘扩展和 Android 无障碍服务只做「采集音频（Opus/M4A）+ 发送 `X-SayEase-Platform` / `X-SayEase-Scene` + 写入输入框」，内存稳定在 `< 25 MB`，绝不触发 OOM。
2. **云端热升级五端同步受益**：只要在 `server/src/ai/profiles.json` 中切到评分更高的 ASR 或 LLM Profile，Windows、macOS、Chrome、iOS、Android **无需发版审包，立刻全部升级**。
3. **客户端也保留同一套 Profile 抽象**：若未来 iOS/Android 提供系统级免内存占用的原生端侧 ASR 接口，也可作为 `local_os` Provider 挂进相同接口，不破坏业务层。

---

## 4. Profile 配置设计示例（开发改配置即切一切）

### 云端 `server/src/ai/profiles.json`
```json
{
  "default_profile": "groq_fast_v1",
  "profiles": {
    "groq_fast_v1": {
      "asr": {
        "provider": "openai_compat",
        "base_url": "https://api.groq.com/openai/v1",
        "api_key_env": "GROQ_API_KEY",
        "model": "whisper-large-v3-turbo",
        "params": { "temperature": 0 }
      },
      "llm": {
        "provider": "openai_compat",
        "base_url": "https://api.groq.com/openai/v1",
        "api_key_env": "GROQ_API_KEY",
        "model": "llama-3.3-70b-versatile",
        "params": { "temperature": 0, "max_tokens": 512, "timeout_ms": 5000 }
      },
      "fast_path_max_words": 5
    },
    "deepgram_gemini_flash": {
      "asr": {
        "provider": "deepgram",
        "api_key_env": "DEEPGRAM_API_KEY",
        "model": "nova-3",
        "params": { "smart_format": false, "language": "multi" }
      },
      "llm": {
        "provider": "gemini",
        "api_key_env": "GEMINI_API_KEY",
        "model": "gemini-3.5-flash-lite",
        "params": { "temperature": 0, "max_tokens": 512, "timeout_ms": 4500 }
      },
      "fast_path_max_words": 5
    }
  }
}
```

### 桌面端 `desktop/configs/profiles.json`
```json
{
  "default_profile": "cloud_full",
  "profiles": {
    "cloud_full": {
      "mode": "cloud_first",
      "audio_codec": "opus_24k",
      "remote_profile": "groq_fast_v1",
      "fallback_local_model": "parakeet-tdt-0.6b-v3-int8"
    },
    "hybrid_fast": {
      "mode": "local_asr_remote_llm",
      "local_asr_model": "parakeet-tdt-0.6b-v3-int8",
      "remote_profile": "groq_fast_v1"
    },
    "local_only": {
      "mode": "local_only",
      "local_asr_model": "parakeet-tdt-0.6b-v3-int8"
    }
  }
}
```

### 移动端（iOS / Android）`mobile/configs/profiles.json`
```json
{
  "default_profile": "mobile_cloud_full",
  "profiles": {
    "mobile_cloud_full": {
      "mode": "cloud_only",
      "audio_codec": "opus_24k",
      "max_memory_mb": 25,
      "remote_profile": "groq_fast_v1",
      "send_app_scene": true,
      "platforms": ["ios_keyboard", "android_ime", "android_overlay"]
    },
    "mobile_os_hybrid": {
      "mode": "local_os_asr_remote_llm",
      "asr_engine": "os_speech_framework",
      "max_memory_mb": 20,
      "remote_format_endpoint": "/v1/format",
      "remote_profile": "groq_fast_v1",
      "notes": "可选扩展：复用 iOS SFSpeechRecognizer / Android SpeechRecognizer 零额外包体出字，再走云端统一 /v1/format 场景整理"
    }
  }
}
```
> **设计要点**：移动端与桌面端共用同一套 `remote_profile` 名称与云端 `/v1/transcribe`、`/v1/format` 协议。云端切换模型或调参时，Desktop、Chrome、iOS、Android 五端同步生效、零客户端发版成本。

---

## 5. 多模型自动化 Benchmark 评测方案（`eval/`）

### 5.1 数据集结构
- `eval/datasets/asr_cases.json`：约 25 条真实 16kHz 音频（英文常规、口音、中文常规、中英混说、轻噪声、短句 2s、长段 25s）+ 人工校对参考文本。
- `eval/datasets/scene_cases.json`：约 25 条场景测试样本（整合 `polish-test-cases.md`），覆盖 `proofread`、`self_correction`、`email`、`todolist`、`summary`、`code_preserve`、`safety_redline`（提问/指令不得被模型自作主张回答）。

### 5.2 5 维加权综合评分（满分 100，体验优先）
| 维度 | 权重 | 计算方式 |
| :--- | :---: | :--- |
| **识别准确度（准）** | 30% | 英文 WER / 中文 CER + 个人词典精确命中率 |
| **端到端延迟（快）** | 25% | P50 / P95 耗时（`< 700ms` 满分，`> 2.2s` 线性扣分） |
| **上下文感知与场景质量** | 25% | 邮件分段/Todo 列表/总结要点/自我纠正/语境一致性（规则检查 + LLM-as-Judge 盲评） |
| **忠实度与安全红线** | 15% | 0 幻觉、不回答问题、数字/货币/单位/人名/代词完整保留、中英文全半角标点规范 |
| **单千分钟成本（COGS）** | 5% | 换算为每 1,000 分钟语音的综合美元成本 |

---

## 6. 分阶段落地计划（不破坏已通过测试的 v0.1.0）

**当前最高优先级**

0. **语音唤醒代替快捷键（P0，下一件要做的事）**：说唤醒词就开始听写，用来代替按 `Right Alt`。唤醒必须在本机完成，环境音不能持续上传。唤醒后沿用现有录音胶囊；停止词或 `Esc` 结束。静音、杂音和旁人说话不能误触发。唤醒稳定之前保留快捷键作为后备，稳定后把快捷键降为设置里的可选项。端侧语音活动检测是这项能力的前置，不单独排到它前面。

**已完成**

1. **Phase 1（后端配置化重构）**：`server/src/ai/` 已提供 Profile、OpenAI-Compat / Deepgram / Gemini 适配器、场景路由、`/v1/format` 与分阶段耗时，并保持 `/v1/transcribe` 与 `/v1/rewrite` 向后兼容。
2. **Phase 2（Benchmark 评测体系）**：`eval/` 已能对场景质量与延迟打分。`groq_gemini` 对 `groq_default` 的一次场景对比为总分 85.6 对 82.9。

**排在 P0 之后**

3. **Phase 3（桌面端上下文轻感知 + 速度升级）**：`profiles.json` 与前台应用轻分类已接入。剩余工作是音频压缩上传（Opus）、短句 Fast-Path 的真实听写验证，以及杂音幻觉收口。杂音收口并入 P0 的端侧检测，不单独插队。
