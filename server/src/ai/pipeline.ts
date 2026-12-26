import { applyLocalFallbackFormat } from "./local-format.js"
import { runASR, runLLM } from "./providers.js"
import { buildSceneSystemPrompt, detectScene, shouldSkipLLMFastPath } from "./scenes.js"
import type { AIProfile, DictateResult, FormatResult, ProviderSecrets, SceneId } from "./types.js"

export function sanitizeLanguage(input: string | undefined): string {
  if (typeof input !== "string") return ""
  const clean = input.trim().toLowerCase()
  if (clean === "auto" || !/^[a-z]{2}$/.test(clean)) return ""
  return clean
}

function scriptCounts(text: string): { cjk: number; latin: number } {
  return {
    cjk: (text.match(/[\u4e00-\u9fff]/g) ?? []).length,
    latin: (text.match(/[A-Za-z]/g) ?? []).length,
  }
}

export function isMostlyCjk(text: string): boolean {
  const { cjk, latin } = scriptCounts(text)
  return cjk >= 4 && cjk > latin
}

export function isMostlyLatin(text: string): boolean {
  const { cjk, latin } = scriptCounts(text)
  return latin >= 8 && cjk === 0
}

/** Polish may clean wording. It may not change the transcript into another language. */
export function polishChangedLanguage(rawText: string, polished: string, language = ""): boolean {
  if (!rawText || !polished) return false
  if (language === "en" && isMostlyCjk(polished)) return true
  if (language === "zh" && isMostlyCjk(rawText) && isMostlyLatin(polished)) return true
  if (isMostlyLatin(rawText) && isMostlyCjk(polished)) return true
  if (isMostlyCjk(rawText) && isMostlyLatin(polished)) return true
  return false
}

export function normalizeChinesePunctuation(text: string): string {
  return text
    .replace(/([\u4e00-\u9fff]),\s*/g, "$1，")
    .replace(/,\s*(?=[\u4e00-\u9fff])/g, "，")
    .replace(/([\u4e00-\u9fff])\.(?=\s|$|[\u4e00-\u9fff])/g, "$1。")
    .replace(/([\u4e00-\u9fff])\?(?=\s|$|[\u4e00-\u9fff])/g, "$1？")
    .replace(/([\u4e00-\u9fff])!(?=\s|$|[\u4e00-\u9fff])/g, "$1！")
    .replace(/([\u4e00-\u9fff]):\s*/g, "$1：")
    .replace(/([\u4e00-\u9fff]);\s*/g, "$1；")
}

function unwrapTranscript(content: string): string {
  return content
    .replace(/^<transcript>\s*|\s*<\/transcript>$/gi, "")
    .replace(/[\u00a0\u2007\u2009\u202f]/g, " ")
    .trim()
}

function isSafePolishLength(rawText: string, cleaned: string, scene: SceneId): boolean {
  if (!cleaned) return false
  if (scene === "summary" || scene === "todolist") {
    return cleaned.length <= rawText.length * 2.2 + 80 && cleaned.length >= Math.min(4, rawText.length * 0.15)
  }
  return cleaned.length <= rawText.length * 1.8 + 40 && cleaned.length >= rawText.length * 0.25
}

type PolishOutcome = {
  text: string
  llmModel: string
  llmProvider: AIProfile["llm"]["provider"]
  llmStatus: "ok" | "fallback_llm" | "local_fallback" | "length_guard" | "lang_guard" | "error"
  llmError?: string
}

async function polishWithFallback(
  rawText: string,
  scene: SceneId,
  profile: AIProfile,
  secrets: ProviderSecrets,
  fetchImpl: typeof fetch,
  opts: { vocab: string[]; lang: string; cursorContext: string; maxTokens: number },
): Promise<PolishOutcome> {
  let polished = rawText
  let usedLlmModel = profile.llm.model
  let usedLlmProvider = profile.llm.provider
  let llmStatus: PolishOutcome["llmStatus"] = "ok"
  let llmError: string | undefined
  const systemPrompt = buildSceneSystemPrompt(scene, opts.vocab, opts.lang, opts.cursorContext)
  const candidates = [profile.llm, ...(profile.fallbackLlms ?? [])]
  let succeeded = false

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i]
    const hasNext = i + 1 < candidates.length
    try {
      const content = await runLLM(
        systemPrompt,
        `<transcript>\n${rawText}\n</transcript>`,
        candidate,
        secrets,
        fetchImpl,
        { maxTokens: opts.maxTokens, skipRateLimitRetry: hasNext },
      )
      const cleaned = unwrapTranscript(content)
      usedLlmModel = candidate.model
      usedLlmProvider = candidate.provider
      if (!isSafePolishLength(rawText, cleaned, scene)) {
        llmStatus = "length_guard"
      } else if (polishChangedLanguage(rawText, cleaned, opts.lang)) {
        llmStatus = "lang_guard"
      } else {
        polished = cleaned
        llmStatus = i === 0 ? "ok" : "fallback_llm"
      }
      succeeded = true
      break
    } catch (err) {
      llmError = `${candidate.model}: ${err instanceof Error ? err.message : String(err)}`.slice(0, 140)
    }
  }

  if (!succeeded) {
    // Tier 3: deterministic 0ms local formatter so quota/network failures never dump ugly unformatted text.
    const localFormatted = applyLocalFallbackFormat(rawText, scene)
    if (localFormatted !== rawText) {
      polished = localFormatted
      llmStatus = "local_fallback"
    } else {
      llmStatus = "error"
    }
  } else {
    // Safety net: even when LLM returned 200, apply deterministic list/term fixes if it left them unformatted.
    const postFixed = applyLocalFallbackFormat(polished, scene)
    if (postFixed !== polished) {
      polished = postFixed
    }
  }

  return {
    text: scene === "code" ? polished : normalizeChinesePunctuation(polished),
    llmModel: usedLlmModel,
    llmProvider: usedLlmProvider,
    llmStatus,
    llmError,
  }
}

export async function dictateAudio(
  audio: Blob,
  profile: AIProfile,
  secrets: ProviderSecrets,
  fetchImpl: typeof fetch,
  opts: { vocabulary?: string[]; language?: string; sceneHint?: SceneId; cursorContext?: string; transcribeOnly?: boolean; now?: () => number } = {},
): Promise<DictateResult> {
  const clock = opts.now ?? Date.now
  const startedAt = clock()
  const lang = sanitizeLanguage(opts.language)
  const vocab = opts.vocabulary ?? []

  const asrStart = clock()
  let asr = await runASR(audio, profile.asr, secrets, fetchImpl, { vocabulary: vocab, language: lang })
  // English dictation must stay English. Whisper can emit Chinese for a Chinese-accented
  // English clip, and the polish model can then keep that translation.
  if (lang === "en" && isMostlyCjk(asr.text)) {
    const retry = await runASR(audio, profile.asr, secrets, fetchImpl, { vocabulary: vocab, language: "en" })
    if (retry.text.trim() && !isMostlyCjk(retry.text)) asr = retry
  }
  const asrMs = Math.max(0, clock() - asrStart)
  const rawText = asr.text.trim()

  const scene = detectScene(rawText, opts.sceneHint)
  if (!rawText) {
    return {
      text: "",
      rawText: "",
      duration: asr.duration,
      meta: {
        profile: profile.id,
        scene,
        asrProvider: profile.asr.provider,
        asrModel: profile.asr.model,
        llmProvider: profile.llm.provider,
        llmModel: profile.llm.model,
        asrMs,
        llmMs: 0,
        totalMs: Math.max(0, clock() - startedAt),
        fastPath: true,
      },
    }
  }

  const skipLLM =
    opts.transcribeOnly === true ||
    profile.llm.provider === "none" ||
    rawText.length < 4 ||
    shouldSkipLLMFastPath(rawText, scene, profile.fastPathMaxWords)

  if (skipLLM) {
    const out = scene === "code" ? rawText : normalizeChinesePunctuation(rawText)
    return {
      text: out,
      rawText,
      duration: asr.duration,
      meta: {
        profile: profile.id,
        scene,
        asrProvider: profile.asr.provider,
        asrModel: profile.asr.model,
        llmProvider: profile.llm.provider,
        llmModel: profile.llm.model,
        asrMs,
        llmMs: 0,
        totalMs: Math.max(0, clock() - startedAt),
        fastPath: true,
      },
    }
  }

  const llmStart = clock()
  const maxTokens = Math.min(profile.llm.params?.maxTokens ?? 1024, Math.max(128, Math.ceil(rawText.length * 2)))
  const outcome = await polishWithFallback(rawText, scene, profile, secrets, fetchImpl, {
    vocab,
    lang,
    cursorContext: opts.cursorContext ?? "",
    maxTokens,
  })
  const llmMs = Math.max(0, clock() - llmStart)

  return {
    text: outcome.text,
    rawText,
    duration: asr.duration,
    meta: {
      profile: profile.id,
      scene,
      asrProvider: profile.asr.provider,
      asrModel: profile.asr.model,
      llmProvider: outcome.llmProvider,
      llmModel: outcome.llmModel,
      asrMs,
      llmMs,
      totalMs: Math.max(0, clock() - startedAt),
      fastPath: false,
      llmStatus: outcome.llmStatus,
      ...(outcome.llmError ? { llmError: outcome.llmError } : {}),
    },
  }
}

/**
 * Formats client-supplied raw text (e.g. from local desktop ASR or mobile OS speech)
 * using the configured cloud LLM profile and scene router.
 */
export async function formatText(
  rawText: string,
  profile: AIProfile,
  secrets: ProviderSecrets,
  fetchImpl: typeof fetch,
  opts: { vocabulary?: string[]; language?: string; sceneHint?: SceneId; cursorContext?: string; now?: () => number } = {},
): Promise<FormatResult> {
  const clock = opts.now ?? Date.now
  const startedAt = clock()
  const trimmed = rawText.trim()
  const scene = detectScene(trimmed, opts.sceneHint)

  if (!trimmed) {
    return {
      text: "",
      scene,
      meta: {
        profile: profile.id,
        scene,
        asrProvider: "client",
        asrModel: "client",
        llmProvider: profile.llm.provider,
        llmModel: profile.llm.model,
        asrMs: 0,
        llmMs: 0,
        totalMs: 0,
        fastPath: true,
      },
    }
  }

  const skipLLM =
    profile.llm.provider === "none" ||
    trimmed.length < 4 ||
    shouldSkipLLMFastPath(trimmed, scene, profile.fastPathMaxWords)

  if (skipLLM) {
    const out = scene === "code" ? trimmed : normalizeChinesePunctuation(trimmed)
    return {
      text: out,
      scene,
      meta: {
        profile: profile.id,
        scene,
        asrProvider: "client",
        asrModel: "client",
        llmProvider: profile.llm.provider,
        llmModel: profile.llm.model,
        asrMs: 0,
        llmMs: 0,
        totalMs: Math.max(0, clock() - startedAt),
        fastPath: true,
      },
    }
  }

  const llmStart = clock()
  const lang = sanitizeLanguage(opts.language)
  const maxTokens = Math.min(2048, Math.max(256, Math.ceil(trimmed.length * 2)))
  const outcome = await polishWithFallback(trimmed, scene, profile, secrets, fetchImpl, {
    vocab: opts.vocabulary ?? [],
    lang,
    cursorContext: opts.cursorContext ?? "",
    maxTokens,
  })
  const llmMs = Math.max(0, clock() - llmStart)
  return {
    text: outcome.text,
    scene,
    meta: {
      profile: profile.id,
      scene,
      asrProvider: "client",
      asrModel: "client",
      llmProvider: outcome.llmProvider,
      llmModel: outcome.llmModel,
      asrMs: 0,
      llmMs,
      totalMs: Math.max(0, clock() - startedAt),
      fastPath: false,
      llmStatus: outcome.llmStatus,
      ...(outcome.llmError ? { llmError: outcome.llmError } : {}),
    },
  }
}
