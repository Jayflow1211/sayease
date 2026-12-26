# SayEase Desktop — Technical Architecture & Design Document

**Targets:** macOS (Apple Silicon `arm64`) & Windows (`x64`)  
**Desktop Shell:** [MyGo](https://github.com/egoist/mygo) (Native GPU UI — Metal / Direct3D 11, no Electron, no WebView)  
**Primary Market:** US & Global English-first, with config-driven multi-language extensibility  
**Core Pillars:** **Fast · Accurate · Context-Aware · Silky Smooth · Privacy-First**

---

## 1. Product Principles & Non-Functional Targets

### 1.1 Hard Performance Targets

| Dimension | Target | How We Achieve It |
| :--- | :--- | :--- |
| **Low Runtime Overhead** | Idle RAM **< 60 MB**; idle CPU **< 0.5%** (installer size is **not** a constraint — UX, accuracy, and speed come first) | MyGo Native GPU UI (no Chromium/WebView) + lazy/on-demand worker loading |
| **Fast** | Hotkey → floating pill visible **< 50 ms**; 10s speech → text pasted **< 0.6 s** on standard CPU | Quantized int8 ONNX models (`sherpa-onnx`) + resident pre-warmed worker + Silero VAD silence trimming |
| **Accurate** | English WER **< 2.5%**; strong punctuation & technical term accuracy | NVIDIA Parakeet TDT v3 (default English/25 European langs) + Whisper Large v3 Turbo / pluggable models + Personal Dictionary |
| **Silky Smooth** | Zero focus stealing, zero clipboard history pollution, works in fullscreen apps & offline | Non-activating floating pill + transactional clipboard paste with privacy flags + 100% offline inference |
| **Private** | **Zero audio or transcript leaves the device by default** | Local-only ASR worker; zero telemetry; encrypted local storage (Keychain / DPAPI) |

### 1.2 Global-First / International Product Standards
SayEase is built and positioned as a clean, international developer/productivity tool targeting the US and global markets first:
- **100% Idiomatic US English** across all UI copy, onboarding, error messages, logs, binary metadata, code comments, and default examples (e.g., `Slack`, `Linear`, `Figma`, `Kubernetes`, `SayEase`).
- **Global CDN & Open Weights Only**: Models are served exclusively from **Cloudflare R2** (`cdn.sayease.app`) with **Hugging Face Hub** as automatic fallback. No region-specific third-party mirrors or non-English vendor strings in shipped binaries or manifests.
- **No Hardcoded Regional Assumptions**: Languages, models, punctuation rules, and UI locales are all externalized into JSON configuration files.

---

## 2. Local Speech Model Research & Selection (Windows + macOS)

### 2.1 Candidate Model Comparison (2026 Cross-Platform Benchmarks)

| Model | Engine | Quantized Size | Speed (RTF — lower is faster) | English WER | Languages | Windows CPU-only UX | Role in SayEase |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Parakeet TDT 0.6B v3 (int8)** | `sherpa-onnx` | ~639 MB (zstd ~480 MB) | Mac `0.065` / Win `0.148` (~0.6–1.5s for 10s audio) | **~2.06%** | 25 European languages (EN, ES, FR, DE, IT, PT, …) | **Excellent** | **Default Global / US Model** |
| **Moonshine Base (int8)** | `sherpa-onnx` | **~42 MB** | Mac `0.019` / Win `0.036` (< 0.4s for 10s audio) | ~3.07% | English | **Instant** | **Instant Starter Model** (3-sec download during onboarding) |
| **Whisper Large-v3-Turbo (Q5_0)** | `whisper.cpp` | ~574 MB | Mac Metal `0.056` / Win Vulkan `0.064` | ~2.41% | 99 languages | Good w/ Vulkan, slower on pure CPU | **Global 99-Language Pack** |
| **SenseVoice-Small (int8)** | `sherpa-onnx` | ~229 MB | Mac `0.025` / Win `0.067` | ~3.42% | ZH, EN, JA, KO, YUE (auto-punctuation) | **Excellent** | **Optional Asian Language Pack** (shown when user adds CJK/Asian langs) |

### 2.2 Unified Engine Strategy
- **Phase 1 Runtime (`sherpa-onnx`)**: Ships official Go bindings and runs on both macOS (`arm64`) and Windows (`x64`) pure CPU with zero GPU driver friction. A single runtime supports **Moonshine Base**, **Parakeet TDT 0.6B v3**, **SenseVoice-Small**, and **Silero VAD (2 MB)**.
- **Phase 2 Runtime (`whisper.cpp`)**: Plugged in behind the exact same `ASREngine` interface for users who want 99-language Whisper Large-v3-Turbo with Metal (macOS) or Vulkan (Windows).

---

## 3. Solving the Large Model Download Experience

To make 42 MB – 640 MB local models feel effortless and instantaneous:

1. **UX-First Bundling (No Artificial Installer Size Cap)**
   - Installer size is not capped (competitors like Typeless ship ~200 MB installers). Bundle whatever runtime, VAD, or local starter weights improve first-run speed, accuracy, and offline reliability; keep heavier optional language packs downloadable on demand.
2. **Progressive Two-Tier Onboarding ("Speak in 5 Seconds")**
   - On first launch, onboarding immediately downloads **Moonshine Base (~42 MB)** in 3–5 seconds so the user can test `Right Alt` dictation right inside onboarding.
   - While the user configures permissions and tests their first sentence, **Parakeet TDT v3 (~480 MB compressed)** downloads silently in the background and hot-swaps automatically on completion.
3. **Global Edge CDN + Multi-Mirror Racing**
   - Primary: **Cloudflare R2** (global edge, zero egress fees, saturated bandwidth).
   - Fallback: **Hugging Face Hub**.
   - Parallel `HEAD` probe (1.5s timeout) selects the fastest mirror automatically; mid-download stalls seamlessly fail over without losing progress.
4. **Resumable Range Downloads + zstd + Atomic Verification**
   - Downloads stream to `<model_id>.tar.zst.part` with HTTP `Range: bytes=<offset>-` resume across pauses, network drops, or restarts.
   - Archives are compressed with `zstd` (15–25% smaller than raw ONNX).
   - Strict **SHA-256** verification before atomic extraction and directory rename.
5. **Persistent Model Storage Across App Updates**
   - Windows: `%LOCALAPPDATA%\SayEase\models\`
   - macOS: `~/Library/Application Support/SayEase/models/`
   - App updates never force users to re-download models. Settings shows exact disk usage with 1-click switch/delete.

---

## 4. Pluggable Architecture (Models + Languages + Engines)

Inspired by **Arion**'s clean domain boundaries and process-isolated worker model:

```text
┌───────────────────────────────────────────────────────────────────────────┐
│                    MyGo Native UI Shell (Main Process)                    │
│  [Floating Waveform Pill]   [System Tray]   [Settings & Models]   [Setup] │
│        ▲                                                       │          │
│        └──────── Non-blocking Event Queue (Main Thread) ───────┘          │
└────────────────────────────────────┬──────────────────────────────────────┘
                                     │
┌────────────────────────────────────▼──────────────────────────────────────┐
│              core/ (Pure Go Domain & Orchestration — Zero OS/UI)          │
│  SessionCoordinator (Idle → Listening → Transcribing → Committing)        │
│  Generation Guard (cancels stale sessions)                                │
│  ModelManager (mirrors, Range resume, SHA-256, hot-swap)                  │
│  LanguageRegistry (config-driven speech langs + cleanup rules + i18n)     │
│  Ports: HotkeyPort | AudioPort | InjectorPort | ASREnginePort             │
└───────┬────────────────────┬───────────────────┬──────────────────────────┘
        │                    │                   │
        ▼                    ▼                   ▼
┌───────────────┐   ┌─────────────────┐   ┌─────────────────────────────────┐
│ infra/holdkey │   │ infra/injector  │   │ infra/asr (Pluggable Drivers)   │
│ Win: WH_KB_LL │   │ Transactional   │   │ ┌─ sherpa-onnx (Parakeet,       │
│ Mac: CGEvent  │   │ Clipboard Paste │   │ │   Moonshine, SenseVoice, VAD) │
└───────────────┘   │ + Privacy Flags │   │ ├─ whisper-cpp (Phase 2)        │
                    │ + Safe Restore  │   │ └─ cloud (Opt-in only, off)     │
┌───────────────┐   └─────────────────┘   │                                 │
│ infra/audio   │                         │ Out-of-process stdio Worker     │
│ miniaudio     │── 16kHz Mono PCM ──────▶│ (sayease-asr-worker)            │
│ + RMS Levels  │   (20ms ring buf)       │ Crash-isolated, pre-warmed      │
└───────────────┘                         └─────────────────────────────────┘
```

### 4.1 Pluggable `ASREngine` Contract
```go
type TranscribeRequest struct {
    SessionID uint64
    PCM16k    []float32 // 16kHz mono float32 [-1, 1]
    Language  string    // BCP-47 code from languages.json, or "auto"
    Hotwords  []string  // Personal Dictionary terms
}

type TranscribeResult struct {
    Text       string
    Language   string
    AudioMs    int64
    InferMs    int64
}

type ASREngine interface {
    ID() string
    Load(ctx context.Context, spec ModelSpec, modelDir string) error
    Transcribe(ctx context.Context, req TranscribeRequest) (TranscribeResult, error)
    Unload() error
}
```

### 4.2 Process-Isolated Worker (`cmd/asr-worker`)
- Native C++/ONNX inference runs in a private child process communicating over anonymous `stdin`/`stdout` binary frames (no TCP ports, no Windows Firewall prompts).
- If a bad audio driver or native library faults, only the worker exits; the MyGo UI stays alive, restarts the worker cleanly, and notifies the user.
- Switching models simply drains the old worker and spawns a new worker with the new `ModelSpec` — **zero app restart required**.

---

## 5. Config-Driven Extensibility (Models, Languages & Testing)

All models, supported languages, and runtime settings are driven by JSON configs (bundled defaults in `configs/`, overridable in user data dir or via `--config` / `--model` / `--lang` CLI flags):

### 5.1 `configs/models.json` — Pluggable Model Catalog
```json
{
  "schema_version": 1,
  "default_model": "parakeet-tdt-0.6b-v3-int8",
  "starter_model": "moonshine-base-int8",
  "models": [
    {
      "id": "moonshine-base-int8",
      "name": "Fast Starter (English)",
      "tier": "starter",
      "engine": "sherpa-onnx",
      "arch": "moonshine",
      "languages": ["en"],
      "size_bytes": 44040192,
      "sha256": "TBD",
      "mirrors": [
        "https://cdn.sayease.app/models/moonshine-base-int8.tar.zst",
        "https://huggingface.co/..."
      ]
    },
    {
      "id": "parakeet-tdt-0.6b-v3-int8",
      "name": "Standard Pro (English & European)",
      "tier": "recommended",
      "engine": "sherpa-onnx",
      "arch": "nemo_transducer",
      "languages": ["en", "es", "fr", "de", "it", "pt", "nl", "pl"],
      "size_bytes": 670040064,
      "sha256": "TBD",
      "mirrors": [
        "https://cdn.sayease.app/models/parakeet-tdt-0.6b-v3-int8.tar.zst",
        "https://huggingface.co/..."
      ]
    },
    {
      "id": "whisper-large-v3-turbo-q5",
      "name": "Multilingual (99 Languages)",
      "tier": "multilingual",
      "engine": "whisper-cpp",
      "arch": "whisper",
      "languages": ["auto"],
      "size_bytes": 601882624,
      "sha256": "TBD",
      "mirrors": [
        "https://cdn.sayease.app/models/whisper-large-v3-turbo-q5.tar.zst",
        "https://huggingface.co/..."
      ]
    }
  ]
}
```

### 5.2 `configs/languages.json` — Extensible Language Registry
Adding a new language requires **zero Go code changes** — just adding an entry to `languages.json` (and an optional UI locale file `configs/locales/<code>.json`):
```json
{
  "schema_version": 1,
  "default_language": "en",
  "languages": [
    {
      "code": "en",
      "name": "English",
      "native_name": "English",
      "recommended_model": "parakeet-tdt-0.6b-v3-int8",
      "fallback_models": ["moonshine-base-int8", "whisper-large-v3-turbo-q5"],
      "cleanup_profile": "latin_default",
      "fillers": ["um", "uh", "erm", "hmm"]
    },
    {
      "code": "es",
      "name": "Spanish",
      "native_name": "Español",
      "recommended_model": "parakeet-tdt-0.6b-v3-int8",
      "fallback_models": ["whisper-large-v3-turbo-q5"],
      "cleanup_profile": "latin_default",
      "fillers": ["eh", "este", "mmm"]
    },
    {
      "code": "fr",
      "name": "French",
      "native_name": "Français",
      "recommended_model": "parakeet-tdt-0.6b-v3-int8",
      "fallback_models": ["whisper-large-v3-turbo-q5"],
      "cleanup_profile": "latin_default",
      "fillers": ["euh", "ben"]
    },
    {
      "code": "de",
      "name": "German",
      "native_name": "Deutsch",
      "recommended_model": "parakeet-tdt-0.6b-v3-int8",
      "fallback_models": ["whisper-large-v3-turbo-q5"],
      "cleanup_profile": "latin_default",
      "fillers": ["äh", "ähm"]
    },
    {
      "code": "auto",
      "name": "Auto-Detect (Multilingual)",
      "native_name": "Auto-Detect",
      "recommended_model": "whisper-large-v3-turbo-q5",
      "fallback_models": ["sensevoice-small-int8"],
      "cleanup_profile": "multilingual",
      "fillers": ["um", "uh"]
    }
  ]
}
```

### 5.3 `config.json` — User & Test Runtime Configuration
```json
{
  "active_model": "parakeet-tdt-0.6b-v3-int8",
  "language": "en",
  "ui_locale": "en",
  "vad_enabled": true,
  "hotkey": {
    "dictation": "RightAlt",
    "mode": "hybrid"
  },
  "inference": {
    "threads": 4,
    "accelerator": "auto"
  },
  "privacy": {
    "cloud_fallback": false,
    "exclude_clipboard_history": true
  },
  "vocabulary": ["SayEase", "Linear", "Figma", "Kubernetes"]
}
```

### 5.4 Automated Benchmark CLI (`cmd/asr-bench`)
Before locking default models, `cmd/asr-bench` evaluates all configured models against the same local WAV corpus and outputs WER, P50/P95 latency, RTF, load time, and peak RSS:
```sh
go run ./cmd/asr-bench --corpus ./testdata/corpus.jsonl --models all --report ./bench-report.md
```

---

## 6. OS-Level Native Adapters (Windows & macOS)

| Capability | Windows (`x64`) | macOS (`arm64`) |
| :--- | :--- | :--- |
| **Global Single-Key Hotkey** (`Right Alt` / `Right Option` + `Esc`) | `SetWindowsHookExW(WH_KEYBOARD_LL)` on `VK_RMENU`, ignoring `LLKHF_INJECTED` events | `CGEventTap` on `kCGEventFlagsChanged` (keycode `61`) + `Esc` (requires Accessibility) |
| **Audio Capture + VAD** | `miniaudio` (WASAPI) 16kHz Mono PCM → 20ms ring buffer + real-time RMS + Silero VAD | `miniaudio` (CoreAudio) 16kHz Mono PCM → 20ms ring buffer + real-time RMS + Silero VAD |
| **Non-Activating Floating Pill** | MyGo `ShowInactive` + `AlwaysOnTop` + `WS_EX_NOACTIVATE \| WS_EX_TOOLWINDOW` | MyGo `ShowInactive` + `NSPanel` (`nonactivatingPanel \| canJoinAllSpaces \| fullScreenAuxiliary`) |
| **Transactional Text Injection** | Snapshot clipboard + seq → write text + `ExcludeClipboardContentFromMonitorProcessing` → release modifiers + `SendInput` `Ctrl+V` → restore if seq unchanged | Snapshot pasteboard + changeCount → write text + `org.nspasteboard.TransientType` → `CGEventPost` `Cmd+V` → restore if changeCount unchanged |

---

## 7. Visual Theme System (Unified with SayEase Chrome)

All MyGo Native UI tokens (`ui/theme.go`) match `chrome/static/sidepanel.css` and `chrome/src/content.ts`:

- **Brand Teal**: `#149c9a` (hover `#0f766e`)
- **Waveform Gradient**: `#149c9a` → `#22c55e`, outer ring `rgba(20, 156, 154, 0.28)`
- **Ready / Success Green**: `#3ee680`
- **Window Surface**: Background `#f8fafc`, Cards `#ffffff`, Borders `#e2e8f0` (`14px` radius)
- **Typography**: Ink `#0f172a`, Muted `#475569` (Segoe UI on Windows, SF Pro on macOS)
- **Floating Recording Pill**: Crisp white rounded pill (`#ffffff`) with 7 live RMS-driven teal-green waveform bars during recording, teal-green spinner during transcription, auto-hiding cleanly on commit.

---

## 8. Repository Layout & Implementation Phases

```text
sayease/desktop/
├── TECH-DESIGN.md                # This document
├── go.mod
├── main.go                       # MyGo entry point
├── configs/
│   ├── models.json               # Pluggable model catalog
│   ├── languages.json            # Extensible language registry
│   └── locales/en.json           # UI strings (i18n-ready)
├── core/                         # Pure Go (zero OS/UI imports)
│   ├── config.go                 # User config + CLI overrides
│   ├── ports.go                  # Hotkey / Audio / Injector / ASREngine ports
│   ├── session.go                # Session + Generation coordinator
│   ├── model_manager.go          # Mirror racing, Range resume, SHA-256, zstd extract
│   ├── language_registry.go      # Language -> model & cleanup routing
│   └── cleanup.go                # Rule-based cleanup & Personal Dictionary
├── infra/
│   ├── asr/                      # Registry, stdio worker client, sherpa-onnx driver
│   ├── audio/                    # miniaudio 16kHz capture + RMS + Silero VAD
│   ├── holdkey/                  # holdkey_windows.go / holdkey_darwin.go
│   └── injector/                 # paste_windows.go / paste_darwin.go
├── cmd/
│   ├── asr-worker/main.go        # Isolated local inference worker
│   └── asr-bench/main.go         # Multi-model WER/RTF benchmark CLI
└── ui/
    ├── theme.go                  # SayEase design tokens
    ├── pill.go                   # White-bg 7-bar live waveform floating pill
    ├── tray.go                   # System tray menu
    ├── settings.go               # Models, Languages, Hotkeys, Personal Dictionary
    └── onboarding.go             # 5-second starter setup + background pro download
```

### Milestones
1. **Phase 1 (Days 1–3)**: Toolchain setup, `desktop/` scaffold, `configs/` (`models.json` + `languages.json`), `ModelManager`, `sherpa-onnx` driver, and `cmd/asr-bench` benchmark on real audio.
2. **Phase 2 (Days 4–7)**: Windows end-to-end MVP — MyGo tray + white-bg green waveform pill + `Right Alt` global hook + `miniaudio` capture + transactional `Ctrl+V` paste.
3. **Phase 3 (Days 8–10)**: Settings UI (Model/Language switcher, Personal Dictionary, Hotkey), 2-tier onboarding, Windows installer (`.exe`).
4. **Phase 4 (Days 11–15)**: macOS Apple Silicon adapters (`holdkey_darwin.go`, `paste_darwin.go`, `NSPanel` overlay, Accessibility/Mic onboarding) + GitHub Actions signed builds. The Windows-to-cloud-Mac procedure is in [MAC-CLOUD-AGENT-PLAYBOOK.md](../MAC-CLOUD-AGENT-PLAYBOOK.md).
