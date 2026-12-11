import { runASR, runLLM } from "./providers.js"
import { buildSceneSystemPrompt, detectScene, shouldSkipLLMFastPath } from "./scenes.js"
import type { AIProfile, DictateResult, FormatResult, ProviderSecrets, SceneId } from "./types.js"

export function sanitizeLanguage(input: string | undefined): string {
  if (typeof input !== "string") return ""
  const clean = input.trim().toLowerCase()
  if (clean === "auto" || !/^[a-z]{2}$/.test(clean)) return ""
  return clean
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
  return content.replace(/^<transcript>\s*|\s*<\/transcript>$/gi, "").trim()
}

function isSafePolishLength(rawText: string, cleaned: string, scene: SceneId): boolean {
  if (!cleaned) return false
  if (scene === "summary" || scene === "todolist") {
    return cleaned.length <= rawText.length * 2.2 + 80 && cleaned.length >= Math.min(4, rawText.length * 0.15)
  }
  return cleaned.length <= rawText.length * 1.8 + 40 && cleaned.length >= rawText.length * 0.25
}

export async function dictateAudio(
  audio: Blob,
  profile: AIProfile,
  secrets: ProviderSecrets,
  fetchImpl: typeof fetch,
  opts: { vocabulary?: string[]; language?: string; sceneHint?: SceneId; now?: () => number } = {},
): Promise<DictateResult> {
  const clock = opts.now ?? Date.now
  const startedAt = clock()
  const lang = sanitizeLanguage(opts.language)
  const vocab = opts.vocabulary ?? []

  const asrStart = clock()
  const asr = await runASR(audio, profile.asr, secrets, fetchImpl, { vocabulary: vocab, language: lang })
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
  let polished = rawText
  try {
    const systemPrompt = buildSceneSystemPrompt(scene, vocab)
    const maxTokens = Math.min(profile.llm.params?.maxTokens ?? 512, Math.max(128, Math.ceil(rawText.length * 2)))
    const content = await runLLM(
      systemPrompt,
      `<transcript>\n${rawText}\n</transcript>`,
      profile.llm,
      secrets,
      fetchImpl,
      { maxTokens },
    )
    const cleaned = unwrapTranscript(content)
    if (isSafePolishLength(rawText, cleaned, scene)) {
      polished = cleaned
    }
  } catch {
    // Graceful degradation: never lose the user's transcribed words if LLM fails
    polished = rawText
  }
  const llmMs = Math.max(0, clock() - llmStart)
  const finalText = scene === "code" ? polished : normalizeChinesePunctuation(polished)

  return {
    text: finalText,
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
      llmMs,
      totalMs: Math.max(0, clock() - startedAt),
      fastPath: false,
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
  opts: { vocabulary?: string[]; sceneHint?: SceneId; now?: () => number } = {},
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
  const systemPrompt = buildSceneSystemPrompt(scene, opts.vocabulary ?? [])
  const maxTokens = Math.min(2048, Math.max(256, Math.ceil(trimmed.length * 2)))
  const content = await runLLM(
    systemPrompt,
    `<transcript>\n${trimmed}\n</transcript>`,
    profile.llm,
    secrets,
    fetchImpl,
    { maxTokens },
  )
  const llmMs = Math.max(0, clock() - llmStart)
  const cleaned = unwrapTranscript(content)
  const out = cleaned || trimmed
  return {
    text: scene === "code" ? out : normalizeChinesePunctuation(out),
    scene,
    meta: {
      profile: profile.id,
      scene,
      asrProvider: "client",
      asrModel: "client",
      llmProvider: profile.llm.provider,
      llmModel: profile.llm.model,
      asrMs: 0,
      llmMs,
      totalMs: Math.max(0, clock() - startedAt),
      fastPath: false,
    },
  }
}
