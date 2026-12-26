export const SCENE_IDS = ["default", "email", "chat", "code", "todolist", "summary"] as const
export type SceneId = (typeof SCENE_IDS)[number]

export type ASRProviderId = "openai_compat" | "deepgram"
export type LLMProviderId = "openai_compat" | "gemini" | "none"

export type SecretKeyName =
  | "GROQ_API_KEY"
  | "OPENAI_API_KEY"
  | "DEEPGRAM_API_KEY"
  | "GEMINI_API_KEY"
  | "OPENROUTER_API_KEY"
  | "CUSTOM_ASR_API_KEY"
  | "CUSTOM_LLM_API_KEY"

export type ProviderSecrets = Partial<Record<SecretKeyName, string>>

export type ASRConfig = {
  provider: ASRProviderId
  baseUrl?: string
  apiKeyEnv: SecretKeyName
  model: string
  timeoutMs: number
  params?: {
    temperature?: number
    smartFormat?: boolean
    punctuate?: boolean
  }
}

export type LLMConfig = {
  provider: LLMProviderId
  baseUrl?: string
  apiKeyEnv?: SecretKeyName
  model: string
  timeoutMs: number
  params?: {
    temperature?: number
    maxTokens?: number
    reasoningEffort?: "low" | "medium" | "high" | "none"
  }
}

export type AIProfile = {
  id: string
  description: string
  asr: ASRConfig
  llm: LLMConfig
  /** Optional fallback LLMs tried immediately on 429/error (separate quota buckets). */
  fallbackLlms?: LLMConfig[]
  /** Skip LLM formatting when transcript has <= N words, no fillers, no self-correction, and default/chat scene. 0 disables fast-path. */
  fastPathMaxWords: number
}

export type ProfileOverrides = {
  activeProfile?: string
  asrProvider?: ASRProviderId
  asrBaseUrl?: string
  asrModel?: string
  asrApiKeyEnv?: SecretKeyName
  llmProvider?: LLMProviderId
  llmBaseUrl?: string
  llmModel?: string
  llmApiKeyEnv?: SecretKeyName
  llmTemperature?: number
  llmReasoningEffort?: "low" | "medium" | "high" | "none"
  fastPathMaxWords?: number
}

export type PipelineMeta = {
  profile: string
  scene: SceneId
  asrProvider: ASRProviderId | "client"
  asrModel: string
  llmProvider: LLMProviderId
  llmModel: string
  asrMs: number
  llmMs: number
  totalMs: number
  fastPath: boolean
  llmStatus?: "ok" | "fallback_llm" | "local_fallback" | "skipped" | "length_guard" | "lang_guard" | "error"
  llmError?: string
}

export type DictateResult = {
  text: string
  rawText: string
  duration: number
  meta: PipelineMeta
}

export type FormatResult = {
  text: string
  scene: SceneId
  meta: PipelineMeta
}
