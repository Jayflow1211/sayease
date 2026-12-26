# SayEase — Local vs. Remote (Cloud) Model Strategy & Hybrid Architecture

> **Purpose:** Evaluate the trade-offs between **on-device (local)** and **cloud (remote)** speech recognition & AI formatting across Desktop (Windows/macOS) and future Mobile (iOS/Android), define ToC vs. ToB positioning, and establish a clean, switchable architecture that keeps implementation details invisible to end users.

---

## 1. Executive Summary

| Dimension | Local (On-Device) | Remote (Cloud API — e.g. Groq / Whisper + LLM) | Verdict for SayEase |
| :--- | :--- | :--- | :--- |
| **Onboarding & Bundling** | Larger installer or model download (no hard installer size cap — UX comes first; comparable to ~200 MB desktop apps like Typeless) | Zero model download required for cloud path; instant first use | **Tie on Desktop; Cloud wins on Mobile** |
| **Raw ASR Accuracy** | Good for clean English (`Parakeet` ~2.1% WER); weaker on accents, noise, code-switching, and niche terms | **Best-in-class** (`Whisper Large-v3-Turbo` / frontier models) across 99+ languages & heavy accents | **Cloud wins** |
| **Smart Cleanup & Formatting** (self-corrections, email layout, tone) | **Major weakness** — raw ASR cannot fix *"move to 9, wait, 9:30"* or format an email; adding a local LLM requires 2–4 GB RAM/disk | **Huge advantage** — 1 fast cloud LLM pass (`gpt-oss` / `Llama` on Groq) formats emails, fixes self-corrections & removes fillers in ~200–400 ms | **Cloud wins decisively** |
| **Mobile (iOS / Android)** | **Severe constraint** — iOS custom keyboard extensions have a hard **~48–60 MB RAM cap** (local models crash immediately) | **Seamless** — same backend powers Windows, macOS, Chrome, iOS & Android with identical quality | **Cloud wins decisively** |
| **Latency** | **Instant (50–300 ms)** on short clips; zero network dependency | Fast (~400–900 ms) on good Wi-Fi; degrades on poor/offline networks | **Local wins** |
| **Offline Availability** | **100% offline** (planes, trains, air-gapped networks) | Requires internet | **Local wins** |
| **Unit Economics (COGS)** | **$0 marginal cost** per minute (scales infinitely on free tier!) | ~$0.004–$0.006/min (requires free-tier quota + paid Pro conversion) | **Local wins on free tier** |
| **Privacy & Enterprise Compliance** | **Strongest** — audio physically never leaves device | Requires strong Zero-Data-Retention (ZDR) agreements + trust messaging | **Local wins for strict ToB** |

---

## 2. Why Typeless & Wispr Flow Choose Remote (Cloud) Models

When you look at what makes Typeless's onboarding feel "magical" (turning *"Um, move standup to 9... wait, 9:30"* into *"Can we move our standup to 9:30?"*, or turning a spoken run-on sentence into a formatted Gmail message with greeting + body + sign-off), **80% of the perceived magic is NOT raw speech-to-text — it is LLM post-processing**:

1. **Raw ASR ≠ Smart Writing**: Even the best local ASR (`Parakeet TDT v3`) only transcribes words literally. It cannot resolve mid-sentence self-corrections, infer paragraph breaks for Gmail, or expand vague references.
2. **Local LLM breaks Runtime Responsiveness**: Running a good enough local LLM (2B–7B parameters) takes 2–5 GB of active RAM and spins up laptop fans — hurting battery and responsiveness even when installer size is unconstrained.
3. **One Pipeline Across Every Platform**: A cloud pipeline guarantees that **Chrome, Windows, macOS, iOS, and Android** deliver the exact same intelligence, formatting quality, Personal Dictionary sync, and instant silent model upgrades (no asking users to re-download 600 MB weights every quarter).
4. **Why Typeless Still Emphasizes Privacy**: Typeless uses cloud inference with **Zero Cloud Data Retention** (audio is processed in memory and discarded immediately, never used for training, history stored locally on device). For 95% of ToC users, *"zero retention, never trains on your data"* completely satisfies their privacy expectations.

---

## 3. Product Positioning: ToC vs. ToB & Mobile Roadmap

### 3.1 ToC (Primary Beachhead — Now → Year 1)
- **Target Users**: Knowledge workers, founders, engineers, writers, sales/PMs who write in Slack, Gmail, Linear, Notion, ChatGPT, and iOS/Android messaging.
- **What They Actually Care About**:
  1. Press 1 key → clean, well-formatted text appears in < 1 second.
  2. Works in **every app** on Desktop **and** Mobile.
  3. Doesn't make them babysit model files, quantization formats, or GPU settings.
- **Optimal Engine**: **Remote (Cloud) default** for smart formatting + 99 languages + mobile parity, with **silent local fallback** when offline (or for free-tier basic dictation to protect COGS!).

### 3.2 ToB / Privacy-Sensitive Teams (Expansion Tier — Year 1+)
- **Target Users**: Legal, healthcare, finance, defense, and security-conscious engineering teams.
- **What They Pay Extra For**: True air-gapped **On-Device Mode** (zero network calls) + SSO + team dictionary.
- **Optimal Engine**: Enable the **Local Engine** as an enterprise/privacy tier toggle (higher ARPU, zero extra backend cost).

### 3.3 Mobile Roadmap Impact (iOS / Android)
- On **iOS**, third-party keyboard extensions (`UIInputViewController`) are strictly memory-capped by Apple (~48–60 MB). Loading a 465 MB ONNX model inside an iOS keyboard is physically impossible; even a companion app suffers battery drain and slow warm-up.
- **Conclusion**: If Mobile is on the roadmap, **Cloud inference MUST be a first-class citizen** in SayEase's architecture from Day 1.

---

## 4. UI Principle: Hide "Local vs. Cloud" Implementation Details

- **Never expose engine plumbing in consumer UI** (no `sherpa-onnx`, `int8`, `whisper-cpp`, or `Local vs. Remote` radio buttons in the main user flow).
- **Why**:
  1. Most users don't care *how* transcription happens — they only care that it is **fast, accurate, and private**.
  2. Exposing "Local vs. Cloud" locks user expectations and creates backlash if you later switch the default engine, roll out a hybrid mode, or optimize cloud routing for better quality.
- **Instead, present user-centric outcomes**:
  - Privacy promise: *"Zero audio retention. Never used for AI training."*
  - Simple quality/mode options (if needed at all): **`Standard`** vs **`Enhanced`** (or automatic routing behind the scenes).

---

## 5. Switchable Hybrid Architecture (Design Patterns & Best Practices)

To support seamless switching between **Local**, **Remote (Cloud)**, and **Hybrid (Offline Fallback / Smart Routing)** without touching any UI or OS-adapter code, use **4 classic Go design patterns**:

### 5.1 Layered Pipeline Architecture

```text
Audio Capture (16kHz PCM)
         │
         ▼
┌──────────────────────────────────────────────────────────┐
│               SpeechPipeline (Facade)                    │
│  1. Router (Strategy + Policy)                           │
│     • Picks Remote vs. Local based on config,            │
│       entitlement, network health, or offline mode       │
│  2. Transcriber (Strategy Interface)                     │
│     • RemoteTranscriber  -> POST /v1/transcribe (Groq)   │
│     • LocalTranscriber   -> sherpa-onnx (Parakeet/etc.)  │
│  3. PostProcessor (Chain of Responsibility)              │
│     • LocalRuleCleaner   -> fillers, vocab, spacing      │
│     • RemoteLLMPolisher  -> self-corrections, Email/Slack│
│  4. FallbackDecorator (Resilience)                       │
│     • Remote timeout/offline -> automatic Local fallback │
└──────────────────────────────────────────────────────────┘
```

### 5.2 Core Go Contracts (`core/pipeline.go`)
```go
// Strategy 1: Pluggable speech-to-text backend (Local OR Remote).
type Transcriber interface {
    Name() string
    Transcribe(ctx context.Context, req TranscribeRequest) (TranscribeResult, error)
}

// Strategy 2: Pluggable post-processing / smart formatting (Local rules OR Remote LLM).
type PostProcessor interface {
    Process(ctx context.Context, raw string, meta ProcessMeta) (string, error)
}

// Decorator: Automatic resilience — tries primary (e.g. Cloud) and falls back to Local if offline.
type FallbackTranscriber struct {
    Primary  Transcriber
    Fallback Transcriber
}

// Factory / Router: Driven purely by config or remote feature flags — zero UI coupling.
type RoutingPolicy string

const (
    RouteCloudFirst RoutingPolicy = "cloud_first" // Best quality + smart formatting; local fallback when offline
    RouteLocalOnly  RoutingPolicy = "local_only"  // Strict offline / enterprise privacy mode
    RouteCloudOnly  RoutingPolicy = "cloud_only"  // Cloud-only client (mobile & low-RAM environments)
)
```

### 5.3 Recommended Rollout Strategy for SayEase
1. **Desktop v0.2 (Now)**: Implement `RemoteTranscriber` (reusing your existing live `https://sayease-api.sayease-jxs.workers.dev/v1/transcribe` — which **already** does Groq Whisper + LLM filler/punctuation/self-correction cleanup!) alongside `LocalTranscriber` (`sherpa-onnx`), wired behind `FallbackTranscriber` + `config.json` (`routing_policy`).
2. **Immediate Benefit**:
   - **Smart formatting works immediately** in Slack & Gmail onboarding (fixing the raw literal output seen in testing).
   - **Zero mandatory multi-step setup** for new users (instant first-use UX; installer size is not artificially capped if bundling VAD/runtime/local models improves UX).
   - **Offline resilience & Enterprise Local Mode** remain 100% preserved in the exact same codebase via a single config switch.
