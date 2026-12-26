import type { ASRConfig, LLMConfig, ProviderSecrets } from "./types.js"

const RATE_LIMIT_RETRY_MS = 800

export type ASRResult = {
  text: string
  duration: number
}

function resolveKey(envName: ASRConfig["apiKeyEnv"] | LLMConfig["apiKeyEnv"], secrets: ProviderSecrets): string {
  if (!envName) return ""
  return secrets[envName] ?? ""
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function retryDelayMs(response: Response): number {
  const header = Number(response.headers.get("retry-after"))
  if (Number.isFinite(header) && header >= 0) return Math.min(header * 1000, RATE_LIMIT_RETRY_MS)
  return RATE_LIMIT_RETRY_MS
}

function audioFilename(mime: string): string {
  const lower = mime.toLowerCase()
  if (lower.includes("wav")) return "audio.wav"
  if (lower.includes("ogg") || lower.includes("opus")) return "audio.ogg"
  if (lower.includes("mp4") || lower.includes("m4a")) return "audio.m4a"
  if (lower.includes("mpeg") || lower.includes("mp3")) return "audio.mp3"
  if (lower.includes("flac")) return "audio.flac"
  return "audio.webm"
}

export async function runASR(
  audio: Blob,
  cfg: ASRConfig,
  secrets: ProviderSecrets,
  fetchImpl: typeof fetch,
  opts: { vocabulary?: string[]; language?: string } = {},
): Promise<ASRResult> {
  const apiKey = resolveKey(cfg.apiKeyEnv, secrets)
  if (!apiKey) throw new Error(`Missing API key ${cfg.apiKeyEnv}`)

  if (cfg.provider === "deepgram") {
    return runDeepgramASR(audio, cfg, apiKey, fetchImpl, opts)
  }
  return runOpenAICompatASR(audio, cfg, apiKey, fetchImpl, opts)
}

async function runOpenAICompatASR(
  audio: Blob,
  cfg: ASRConfig,
  apiKey: string,
  fetchImpl: typeof fetch,
  opts: { vocabulary?: string[]; language?: string },
): Promise<ASRResult> {
  const baseUrl = (cfg.baseUrl ?? "https://api.groq.com/openai/v1").replace(/\/+$/, "")
  const endpoint = `${baseUrl}/audio/transcriptions`
  const vocab = (opts.vocabulary ?? []).map((v) => v.trim()).filter(Boolean)
  // Only pass Whisper `prompt` when the user has custom vocabulary. Passing a
  // static default prompt causes Whisper to echo those words on noise/silence.
  const prompt = vocab.length ? vocab.join(", ") : ""
  const filename = audioFilename(audio.type)

  const post = (timeoutMs: number) => {
    const body = new FormData()
    body.append("file", audio, filename)
    body.append("model", cfg.model)
    body.append("temperature", String(cfg.params?.temperature ?? 0))
    if (opts.language) body.append("language", opts.language)
    if (prompt) body.append("prompt", prompt)
    body.append("response_format", "verbose_json")
    return fetchImpl(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body,
      signal: AbortSignal.timeout(timeoutMs),
    })
  }

  let response = await post(cfg.timeoutMs)
  if (response.status === 429) {
    await response.arrayBuffer().catch(() => undefined)
    await delay(retryDelayMs(response))
    response = await post(Math.max(1_000, cfg.timeoutMs - RATE_LIMIT_RETRY_MS))
  }
  warnIfQuotaLow(response, cfg.model)
  const raw = await response.text()
  if (!response.ok) throw new Error(`ASR ${response.status}`)
  const parsed = JSON.parse(raw) as {
    text?: unknown
    duration?: unknown
    segments?: Array<{
      text?: unknown
      no_speech_prob?: unknown
      avg_logprob?: unknown
      compression_ratio?: unknown
    }>
  }
  if (typeof parsed.text !== "string") throw new Error("ASR response had no text")
  const duration = typeof parsed.duration === "number" ? parsed.duration : 0

  // Filter Whisper silence/noise hallucinations using verbose_json segment confidence signals.
  if (Array.isArray(parsed.segments) && parsed.segments.length > 0) {
    const totalSegments = parsed.segments.length
    const kept = parsed.segments
      .filter((seg) => !isWhisperHallucinationSegment(seg, duration, totalSegments))
      .map((seg) => (typeof seg.text === "string" ? seg.text.trim() : ""))
      .filter(Boolean)
    return { text: kept.join(" ").trim(), duration }
  }

  return {
    text: parsed.text.trim(),
    duration,
  }
}

const WHISPER_SILENCE_HALLUCINATION_RE =
  /^(?:thank\s+you(?:\s+very\s+much)?\.?|thanks\s+for\s+watching\.?|you\.?|bye\.?|subtitles\s+by\b.*|sayease[,\s]+gmail\b.*|谢谢观看[。！]?|感谢观看[。！]?|字幕由.*)$/i

// Matches token repetition loops like "cout, cout, cout, cout" or "uh, uh, uh, uh".
const REPETITION_LOOP_RE = /\b(\w{1,16})(?:[\s,.;:!?]+\1){3,}\b/i

function isWhisperHallucinationSegment(
  seg: {
    text?: unknown
    no_speech_prob?: unknown
    avg_logprob?: unknown
    compression_ratio?: unknown
  },
  duration: number,
  totalSegments: number,
): boolean {
  const text = typeof seg.text === "string" ? seg.text.trim() : ""
  if (!text) return true
  const noSpeech = typeof seg.no_speech_prob === "number" ? seg.no_speech_prob : 0
  const avgLogProb = typeof seg.avg_logprob === "number" ? seg.avg_logprob : 0
  const compressionRatio = typeof seg.compression_ratio === "number" ? seg.compression_ratio : 0
  if (noSpeech >= 0.72) return true
  if (avgLogProb <= -1.0) return true
  if (compressionRatio >= 2.4) return true
  if (REPETITION_LOOP_RE.test(text) && (avgLogProb <= -0.45 || noSpeech >= 0.15)) return true
  if (WHISPER_SILENCE_HALLUCINATION_RE.test(text)) {
    if (noSpeech >= 0.12 || avgLogProb <= -0.45) return true
    if (duration >= 2.2 && totalSegments === 1) return true
  }
  return false
}

async function runDeepgramASR(
  audio: Blob,
  cfg: ASRConfig,
  apiKey: string,
  fetchImpl: typeof fetch,
  opts: { vocabulary?: string[]; language?: string },
): Promise<ASRResult> {
  const baseUrl = (cfg.baseUrl ?? "https://api.deepgram.com/v1/listen").replace(/\?.*$/, "")
  const params = new URLSearchParams({
    model: cfg.model,
    punctuate: String(cfg.params?.punctuate ?? true),
    smart_format: String(cfg.params?.smartFormat ?? false),
  })
  if (opts.language) {
    params.set("language", opts.language)
  } else {
    params.set("detect_language", "true")
  }
  for (const term of (opts.vocabulary ?? []).slice(0, 20)) {
    params.append("keyterm", term)
  }
  const endpoint = `${baseUrl}?${params.toString()}`
  const bytes = await audio.arrayBuffer()
  const contentType = audio.type || "audio/wav"

  const post = (timeoutMs: number) =>
    fetchImpl(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Token ${apiKey}`,
        "Content-Type": contentType,
      },
      body: bytes,
      signal: AbortSignal.timeout(timeoutMs),
    })

  let response = await post(cfg.timeoutMs)
  if (response.status === 429) {
    await response.arrayBuffer().catch(() => undefined)
    await delay(retryDelayMs(response))
    response = await post(Math.max(1_000, cfg.timeoutMs - RATE_LIMIT_RETRY_MS))
  }
  const raw = await response.text()
  if (!response.ok) throw new Error(`Deepgram ${response.status}`)
  const parsed = JSON.parse(raw) as {
    metadata?: { duration?: unknown }
    results?: { channels?: Array<{ alternatives?: Array<{ transcript?: unknown }> }> }
  }
  const transcript = parsed.results?.channels?.[0]?.alternatives?.[0]?.transcript
  if (typeof transcript !== "string") throw new Error("Deepgram response had no transcript")
  return {
    text: transcript.trim(),
    duration: typeof parsed.metadata?.duration === "number" ? parsed.metadata.duration : 0,
  }
}

export async function runLLM(
  systemPrompt: string,
  userContent: string,
  cfg: LLMConfig,
  secrets: ProviderSecrets,
  fetchImpl: typeof fetch,
  overrides: { temperature?: number; maxTokens?: number; timeoutMs?: number; skipRateLimitRetry?: boolean } = {},
): Promise<string> {
  if (cfg.provider === "none") return userContent
  const apiKey = resolveKey(cfg.apiKeyEnv, secrets)
  if (!apiKey) throw new Error(`Missing API key ${cfg.apiKeyEnv ?? "LLM"}`)

  const timeoutMs = overrides.timeoutMs ?? cfg.timeoutMs
  const temperature = overrides.temperature ?? cfg.params?.temperature ?? 0
  const maxTokens = overrides.maxTokens ?? cfg.params?.maxTokens ?? 512
  const skipRateLimitRetry = overrides.skipRateLimitRetry === true

  if (cfg.provider === "gemini") {
    return runGeminiLLM(systemPrompt, userContent, cfg, apiKey, fetchImpl, { temperature, maxTokens, timeoutMs, skipRateLimitRetry })
  }
  return runOpenAICompatLLM(systemPrompt, userContent, cfg, apiKey, fetchImpl, { temperature, maxTokens, timeoutMs, skipRateLimitRetry })
}

async function runOpenAICompatLLM(
  systemPrompt: string,
  userContent: string,
  cfg: LLMConfig,
  apiKey: string,
  fetchImpl: typeof fetch,
  opts: { temperature: number; maxTokens: number; timeoutMs: number; skipRateLimitRetry?: boolean },
): Promise<string> {
  const baseUrl = (cfg.baseUrl ?? "https://api.groq.com/openai/v1").replace(/\/+$/, "")
  const endpoint = `${baseUrl}/chat/completions`

  const bodyObj: Record<string, unknown> = {
    model: cfg.model,
    temperature: opts.temperature,
    max_tokens: opts.maxTokens,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userContent },
    ],
  }
  if (cfg.params?.reasoningEffort && cfg.params.reasoningEffort !== "none") {
    bodyObj.reasoning_effort = cfg.params.reasoningEffort
  }
  const payload = JSON.stringify(bodyObj)

  const post = (timeoutMs: number) =>
    fetchImpl(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: payload,
      signal: AbortSignal.timeout(timeoutMs),
    })

  let response = await post(opts.timeoutMs)
  if (response.status === 429 && !opts.skipRateLimitRetry) {
    await response.arrayBuffer().catch(() => undefined)
    await delay(retryDelayMs(response))
    response = await post(Math.max(1_000, opts.timeoutMs - RATE_LIMIT_RETRY_MS))
  }
  const raw = await response.text()
  if (!response.ok) throw new Error(`LLM ${response.status}`)
  const parsed = JSON.parse(raw) as {
    choices?: Array<{ message?: { content?: unknown } }>
  }
  const content = parsed.choices?.[0]?.message?.content
  if (typeof content !== "string") throw new Error("LLM response had no text")
  return stripReasoning(content)
}

async function runGeminiLLM(
  systemPrompt: string,
  userContent: string,
  cfg: LLMConfig,
  apiKey: string,
  fetchImpl: typeof fetch,
  opts: { temperature: number; maxTokens: number; timeoutMs: number; skipRateLimitRetry?: boolean },
): Promise<string> {
  const baseUrl = (cfg.baseUrl ?? "https://generativelanguage.googleapis.com/v1beta").replace(/\/+$/, "")
  const modelId = cfg.model.replace(/^models\//, "")
  const endpoint = `${baseUrl}/models/${modelId}:generateContent`
  const generationConfig: Record<string, unknown> = {
    temperature: opts.temperature,
    maxOutputTokens: opts.maxTokens,
  }
  // Hidden thinking is what stretched one short summary to 4.8s.
  // 2.5 accepts a token budget; 3.x accepts a level. "minimal" keeps the visible answer only.
  if (modelId.startsWith("gemini-2.5")) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 }
  } else if (modelId.startsWith("gemini-3") || modelId.startsWith("gemini-flash")) {
    generationConfig.thinkingConfig = { thinkingLevel: "minimal" }
  }
  const payload = JSON.stringify({
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents: [{ role: "user", parts: [{ text: userContent }] }],
    generationConfig,
  })

  const post = (timeoutMs: number) =>
    fetchImpl(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: payload,
      signal: AbortSignal.timeout(timeoutMs),
    })

  let response = await post(opts.timeoutMs)
  if (response.status === 429 && !opts.skipRateLimitRetry) {
    await response.arrayBuffer().catch(() => undefined)
    await delay(retryDelayMs(response))
    response = await post(Math.max(1_000, opts.timeoutMs - RATE_LIMIT_RETRY_MS))
  }
  const raw = await response.text()
  if (!response.ok) {
    let detail = ""
    try {
      const errBody = JSON.parse(raw) as { error?: { message?: string } }
      detail = errBody.error?.message?.replace(/\s+/g, " ").slice(0, 180) ?? ""
    } catch {
      detail = ""
    }
    throw new Error(detail ? `Gemini ${response.status}: ${detail}` : `Gemini ${response.status}`)
  }
  const parsed = JSON.parse(raw) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: unknown; thought?: unknown }> } }>
  }
  const parts = parsed.candidates?.[0]?.content?.parts ?? []
  const text = parts
    .filter((p) => p.thought !== true)
    .map((p) => (typeof p.text === "string" ? p.text : ""))
    .join("")
    .trim()
  if (!text) throw new Error("Gemini response had no text")
  return stripReasoning(text)
}

function warnIfQuotaLow(response: Response, model: string): void {
  const raw = response.headers.get("x-ratelimit-remaining-requests")
  const remaining = raw === null ? Number.NaN : Number(raw)
  if (Number.isFinite(remaining) && remaining <= 3) {
    console.warn(`ASR quota low (${model}): ${remaining} requests left in this window`)
  }
}

export function stripReasoning(text: string): string {
  return text.replace(/<(think|reasoning|analysis)>[\s\S]*?<\/\1>/gi, "").trim()
}
