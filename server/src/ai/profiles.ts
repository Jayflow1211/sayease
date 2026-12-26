import type { AIProfile, ASRProviderId, LLMProviderId, ProfileOverrides, SecretKeyName } from "./types.js"

const GROQ_BASE_URL = "https://api.groq.com/openai/v1"
const OPENAI_BASE_URL = "https://api.openai.com/v1"

/**
 * Built-in AI model profiles.
 * Switch active profile via wrangler env var `ACTIVE_PROFILE` or per-field env overrides
 * (`ASR_MODEL`, `LLM_MODEL`, `LLM_PROVIDER`, etc.) with zero code edits.
 */
export const BUILTIN_PROFILES: Record<string, AIProfile> = {
  // Default production profile (backward-compatible with v0.1.0 / v1.1.5)
  groq_default: {
    id: "groq_default",
    description: "Groq Whisper Large-v3-Turbo + gpt-oss-20b (current baseline)",
    asr: {
      provider: "openai_compat",
      baseUrl: GROQ_BASE_URL,
      apiKeyEnv: "GROQ_API_KEY",
      model: "whisper-large-v3-turbo",
      timeoutMs: 45_000,
      params: { temperature: 0 },
    },
    llm: {
      provider: "openai_compat",
      baseUrl: GROQ_BASE_URL,
      apiKeyEnv: "GROQ_API_KEY",
      model: "openai/gpt-oss-20b",
      timeoutMs: 6_000,
      params: { temperature: 0, maxTokens: 512, reasoningEffort: "low" },
    },
    fastPathMaxWords: 0,
  },

  // Fast non-reasoning candidate on Groq (Llama 3.3 70B)
  groq_llama70b: {
    id: "groq_llama70b",
    description: "Groq Whisper Large-v3-Turbo + Llama 3.3 70B Versatile (non-reasoning)",
    asr: {
      provider: "openai_compat",
      baseUrl: GROQ_BASE_URL,
      apiKeyEnv: "GROQ_API_KEY",
      model: "whisper-large-v3-turbo",
      timeoutMs: 45_000,
      params: { temperature: 0 },
    },
    llm: {
      provider: "openai_compat",
      baseUrl: GROQ_BASE_URL,
      apiKeyEnv: "GROQ_API_KEY",
      model: "llama-3.3-70b-versatile",
      timeoutMs: 6_000,
      params: { temperature: 0, maxTokens: 512 },
    },
    fastPathMaxWords: 5,
  },

  // Ultra-fast non-reasoning candidate on Groq (Llama 4 Scout)
  groq_scout: {
    id: "groq_scout",
    description: "Groq Whisper Large-v3-Turbo + Llama 4 Scout 17B (ultra-fast)",
    asr: {
      provider: "openai_compat",
      baseUrl: GROQ_BASE_URL,
      apiKeyEnv: "GROQ_API_KEY",
      model: "whisper-large-v3-turbo",
      timeoutMs: 45_000,
      params: { temperature: 0 },
    },
    llm: {
      provider: "openai_compat",
      baseUrl: GROQ_BASE_URL,
      apiKeyEnv: "GROQ_API_KEY",
      model: "meta-llama/llama-4-scout-17b-16e-instruct",
      timeoutMs: 6_000,
      params: { temperature: 0, maxTokens: 512 },
    },
    fastPathMaxWords: 5,
  },

  // Multi-vendor fast candidate: Deepgram Nova-3 + Gemini 3.5 Flash-Lite
  deepgram_gemini: {
    id: "deepgram_gemini",
    description: "Deepgram Nova-3 + Gemini 3.5 Flash-Lite",
    asr: {
      provider: "deepgram",
      baseUrl: "https://api.deepgram.com/v1/listen",
      apiKeyEnv: "DEEPGRAM_API_KEY",
      model: "nova-3",
      timeoutMs: 30_000,
      params: { smartFormat: false, punctuate: true },
    },
    llm: {
      provider: "gemini",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta",
      apiKeyEnv: "GEMINI_API_KEY",
      model: "gemini-3.5-flash-lite",
      timeoutMs: 6_000,
      params: { temperature: 0, maxTokens: 512 },
    },
    fastPathMaxWords: 5,
  },

  // Groq Whisper + Gemini 3.5 Flash-Lite
  groq_gemini: {
    id: "groq_gemini",
    description: "Groq Whisper Large-v3-Turbo + Gemini 3.5 Flash-Lite",
    asr: {
      provider: "openai_compat",
      baseUrl: GROQ_BASE_URL,
      apiKeyEnv: "GROQ_API_KEY",
      model: "whisper-large-v3-turbo",
      timeoutMs: 45_000,
      params: { temperature: 0 },
    },
    llm: {
      provider: "gemini",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta",
      apiKeyEnv: "GEMINI_API_KEY",
      model: "gemini-3.5-flash-lite",
      timeoutMs: 6_000,
      params: { temperature: 0, maxTokens: 512 },
    },
    fastPathMaxWords: 5,
  },

  // OpenAI candidate: gpt-4o-mini-transcribe + gpt-4.1-mini
  openai_mini: {
    id: "openai_mini",
    description: "OpenAI gpt-4o-mini-transcribe + gpt-4.1-mini",
    asr: {
      provider: "openai_compat",
      baseUrl: OPENAI_BASE_URL,
      apiKeyEnv: "OPENAI_API_KEY",
      model: "gpt-4o-mini-transcribe",
      timeoutMs: 45_000,
      params: { temperature: 0 },
    },
    llm: {
      provider: "openai_compat",
      baseUrl: OPENAI_BASE_URL,
      apiKeyEnv: "OPENAI_API_KEY",
      model: "gpt-4.1-mini",
      timeoutMs: 8_000,
      params: { temperature: 0, maxTokens: 512 },
    },
    fastPathMaxWords: 5,
  },

  // Higher-accuracy Whisper Large-v3 + Qwen 3.8 27B (active on Groq)
  groq_whisper_v3: {
    id: "groq_whisper_v3",
    description: "Groq Whisper Large-v3 + Qwen 3.8 27B (higher accuracy ASR + EN/ZH LLM)",
    asr: {
      provider: "openai_compat",
      baseUrl: GROQ_BASE_URL,
      apiKeyEnv: "GROQ_API_KEY",
      model: "whisper-large-v3",
      timeoutMs: 45_000,
      params: { temperature: 0 },
    },
    llm: {
      provider: "openai_compat",
      baseUrl: GROQ_BASE_URL,
      apiKeyEnv: "GROQ_API_KEY",
      model: "qwen/qwen3.8-27b",
      timeoutMs: 6_000,
      params: { temperature: 0, maxTokens: 1024 },
    },
    fallbackLlms: [
      {
        provider: "openai_compat",
        baseUrl: GROQ_BASE_URL,
        apiKeyEnv: "GROQ_API_KEY",
        model: "openai/gpt-oss-120b",
        timeoutMs: 6_000,
        params: { temperature: 0, maxTokens: 1024, reasoningEffort: "low" },
      },
      {
        provider: "openai_compat",
        baseUrl: GROQ_BASE_URL,
        apiKeyEnv: "GROQ_API_KEY",
        model: "openai/gpt-oss-20b",
        timeoutMs: 6_000,
        params: { temperature: 0, maxTokens: 1024, reasoningEffort: "low" },
      },
    ],
    fastPathMaxWords: 5,
  },

  // Active Groq EN/ZH candidate: Whisper Turbo + Qwen 3.8 27B
  groq_qwen: {
    id: "groq_qwen",
    description: "Groq Whisper Large-v3-Turbo + Qwen 3.8 27B (fast EN/ZH)",
    asr: {
      provider: "openai_compat",
      baseUrl: GROQ_BASE_URL,
      apiKeyEnv: "GROQ_API_KEY",
      model: "whisper-large-v3-turbo",
      timeoutMs: 45_000,
      params: { temperature: 0 },
    },
    llm: {
      provider: "openai_compat",
      baseUrl: GROQ_BASE_URL,
      apiKeyEnv: "GROQ_API_KEY",
      model: "qwen/qwen3.8-27b",
      timeoutMs: 6_000,
      params: { temperature: 0, maxTokens: 1024 },
    },
    fallbackLlms: [
      {
        provider: "openai_compat",
        baseUrl: GROQ_BASE_URL,
        apiKeyEnv: "GROQ_API_KEY",
        model: "openai/gpt-oss-120b",
        timeoutMs: 6_000,
        params: { temperature: 0, maxTokens: 1024, reasoningEffort: "low" },
      },
    ],
    fastPathMaxWords: 5,
  },

  // Active Groq high-capability candidate: Whisper Turbo + gpt-oss-120b
  groq_gpt120b: {
    id: "groq_gpt120b",
    description: "Groq Whisper Large-v3-Turbo + gpt-oss-120b (higher accuracy LLM)",
    asr: {
      provider: "openai_compat",
      baseUrl: GROQ_BASE_URL,
      apiKeyEnv: "GROQ_API_KEY",
      model: "whisper-large-v3-turbo",
      timeoutMs: 45_000,
      params: { temperature: 0 },
    },
    llm: {
      provider: "openai_compat",
      baseUrl: GROQ_BASE_URL,
      apiKeyEnv: "GROQ_API_KEY",
      model: "openai/gpt-oss-120b",
      timeoutMs: 8_000,
      params: { temperature: 0, maxTokens: 512, reasoningEffort: "low" },
    },
    fastPathMaxWords: 5,
  },

  // Active Groq A/B baseline: gpt-oss-20b with Fast-Path enabled
  groq_gpt20b_fast: {
    id: "groq_gpt20b_fast",
    description: "Groq Whisper Large-v3-Turbo + gpt-oss-20b (fast-path enabled)",
    asr: {
      provider: "openai_compat",
      baseUrl: GROQ_BASE_URL,
      apiKeyEnv: "GROQ_API_KEY",
      model: "whisper-large-v3-turbo",
      timeoutMs: 45_000,
      params: { temperature: 0 },
    },
    llm: {
      provider: "openai_compat",
      baseUrl: GROQ_BASE_URL,
      apiKeyEnv: "GROQ_API_KEY",
      model: "openai/gpt-oss-20b",
      timeoutMs: 6_000,
      params: { temperature: 0, maxTokens: 512, reasoningEffort: "low" },
    },
    fastPathMaxWords: 5,
  },

  // Baseline raw ASR only (for benchmark comparison)
  groq_asr_only: {
    id: "groq_asr_only",
    description: "Groq Whisper Large-v3-Turbo only (no LLM post-processing)",
    asr: {
      provider: "openai_compat",
      baseUrl: GROQ_BASE_URL,
      apiKeyEnv: "GROQ_API_KEY",
      model: "whisper-large-v3-turbo",
      timeoutMs: 45_000,
      params: { temperature: 0 },
    },
    llm: {
      provider: "none",
      model: "none",
      timeoutMs: 0,
    },
    fastPathMaxWords: 0,
  },

  // Higher-accuracy raw ASR only (for benchmark comparison)
  groq_v3_asr_only: {
    id: "groq_v3_asr_only",
    description: "Groq Whisper Large-v3 only (no LLM post-processing)",
    asr: {
      provider: "openai_compat",
      baseUrl: GROQ_BASE_URL,
      apiKeyEnv: "GROQ_API_KEY",
      model: "whisper-large-v3",
      timeoutMs: 45_000,
      params: { temperature: 0 },
    },
    llm: {
      provider: "none",
      model: "none",
      timeoutMs: 0,
    },
    fastPathMaxWords: 0,
  },
}

export const DEFAULT_PROFILE_ID = "groq_default"

export function listProfileIds(): string[] {
  return Object.keys(BUILTIN_PROFILES)
}

function cloneProfile(p: AIProfile): AIProfile {
  return {
    ...p,
    asr: { ...p.asr, params: p.asr.params ? { ...p.asr.params } : undefined },
    llm: { ...p.llm, params: p.llm.params ? { ...p.llm.params } : undefined },
  }
}

export function resolveProfile(overrides: ProfileOverrides = {}, requestedProfileId?: string): AIProfile {
  const chosenId =
    (requestedProfileId && BUILTIN_PROFILES[requestedProfileId] ? requestedProfileId : undefined) ??
    (overrides.activeProfile && BUILTIN_PROFILES[overrides.activeProfile] ? overrides.activeProfile : undefined) ??
    DEFAULT_PROFILE_ID

  const profile = cloneProfile(BUILTIN_PROFILES[chosenId])

  if (overrides.asrProvider) profile.asr.provider = overrides.asrProvider
  if (overrides.asrBaseUrl) profile.asr.baseUrl = overrides.asrBaseUrl
  if (overrides.asrModel) profile.asr.model = overrides.asrModel
  if (overrides.asrApiKeyEnv) profile.asr.apiKeyEnv = overrides.asrApiKeyEnv

  if (overrides.llmProvider) profile.llm.provider = overrides.llmProvider
  if (overrides.llmBaseUrl) profile.llm.baseUrl = overrides.llmBaseUrl
  if (overrides.llmModel) profile.llm.model = overrides.llmModel
  if (overrides.llmApiKeyEnv) profile.llm.apiKeyEnv = overrides.llmApiKeyEnv
  if (typeof overrides.llmTemperature === "number" && Number.isFinite(overrides.llmTemperature)) {
    profile.llm.params = { ...profile.llm.params, temperature: overrides.llmTemperature }
  }
  if (overrides.llmReasoningEffort) {
    profile.llm.params = { ...profile.llm.params, reasoningEffort: overrides.llmReasoningEffort }
  }
  if (typeof overrides.fastPathMaxWords === "number" && overrides.fastPathMaxWords >= 0) {
    profile.fastPathMaxWords = overrides.fastPathMaxWords
  }

  return profile
}

export function parseASRProvider(v: string | undefined): ASRProviderId | undefined {
  return v === "openai_compat" || v === "deepgram" ? v : undefined
}

export function parseLLMProvider(v: string | undefined): LLMProviderId | undefined {
  return v === "openai_compat" || v === "gemini" || v === "none" ? v : undefined
}

export function parseSecretKeyName(v: string | undefined): SecretKeyName | undefined {
  switch (v) {
    case "GROQ_API_KEY":
    case "OPENAI_API_KEY":
    case "DEEPGRAM_API_KEY":
    case "GEMINI_API_KEY":
    case "OPENROUTER_API_KEY":
    case "CUSTOM_ASR_API_KEY":
    case "CUSTOM_LLM_API_KEY":
      return v
    default:
      return undefined
  }
}
