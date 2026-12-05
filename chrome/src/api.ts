const TIMEOUT_MS = 55_000

export type Plan = { id: string; label: string; price: string; period: string; url: string }

export type Status = {
  plan: "free" | "pro"
  lifetime: boolean
  proUntil: string | null
  freeSeconds: number
  usedSeconds: number
  remainingSeconds: number
  plans: Plan[]
  pricingUrl?: string
  email?: string
}

export type Transcript = { text: string; seconds: number; status: Status }

export class ApiError extends Error {
  constructor(readonly code: string, message: string, readonly status?: Status) {
    super(message)
  }
}

const MESSAGES: Record<string, string> = {
  quota_exhausted: "Your free minutes are used up. Upgrade to keep dictating.",
  ip_limit: "Too many free minutes from this network today. Try again tomorrow, or upgrade.",
  daily_limit: "You reached today's fair-use limit. It resets at midnight UTC.",
  rewrite_limit: "You reached today's free polish limit. Try again tomorrow, or upgrade.",
  transcription_failed: "Transcription failed. Please try again.",
  rewrite_failed: "Polish failed. Please try again.",
  text_too_long: "Select a shorter passage (up to 2,500 characters).",
  empty_text: "Select some text to polish.",
  missing_style: "Set your writing style in the SayEase side panel first.",
  style_not_implemented: "My Style is coming soon.",
  audio_too_large: "The recording was too long.",
  empty_audio: "No audio captured",
  timeout: "SayEase did not answer in time. Please try again.",
  offline: "Could not reach SayEase. Check your internet connection.",
}

export type ReviewStats = {
  dictations: number
  polishes: number
  dismissed: boolean
}

export const REVIEW_DICTATION_THRESHOLD = 5
export const REVIEW_POLISH_THRESHOLD = 3
export const STORE_REVIEW_URL = "https://chromewebstore.google.com/detail/jkbdnagkhjbifmlgkkanhandgcdakmfk/reviews"

export function normalizeReviewStats(value: unknown): ReviewStats {
  if (typeof value !== "object" || value === null) return { dictations: 0, polishes: 0, dismissed: false }
  const candidate = value as Partial<ReviewStats>
  return {
    dictations: typeof candidate.dictations === "number" && candidate.dictations > 0 ? Math.floor(candidate.dictations) : 0,
    polishes: typeof candidate.polishes === "number" && candidate.polishes > 0 ? Math.floor(candidate.polishes) : 0,
    dismissed: candidate.dismissed === true,
  }
}

export function shouldShowReviewPrompt(value: unknown): boolean {
  const stats = normalizeReviewStats(value)
  if (stats.dismissed) return false
  return stats.dictations >= REVIEW_DICTATION_THRESHOLD || stats.polishes >= REVIEW_POLISH_THRESHOLD
}

export function normalizeVocabulary(value: unknown): string[] {
  const raw = Array.isArray(value) ? value : typeof value === "string" ? value.split(/[\n,，;；]+/) : []
  const seen = new Set<string>()
  const result: string[] = []
  let total = 0
  for (const item of raw) {
    if (typeof item !== "string") continue
    const cleaned = item.replace(/[<>`]/g, "").replace(/\s+/g, " ").trim().slice(0, 40)
    if (cleaned.length < 2) continue
    const key = cleaned.toLowerCase()
    if (seen.has(key)) continue
    if (result.length >= 50 || total + cleaned.length + 2 > 400) break
    seen.add(key)
    result.push(cleaned)
    total += cleaned.length + 2
  }
  return result
}

export function addVocabularyTerm(current: string[], term: string): { next: string[]; added: boolean } {
  const base = normalizeVocabulary(current)
  const existing = new Set(base.map((item) => item.toLowerCase()))
  const fresh = normalizeVocabulary(term).filter((item) => !existing.has(item.toLowerCase()))
  if (fresh.length === 0) return { next: base, added: false }
  const next = normalizeVocabulary([...fresh, ...base])
  return { next, added: next.length > base.length }
}

export function removeVocabularyTerm(current: string[], term: string): { next: string[]; removed: boolean } {
  const base = normalizeVocabulary(current)
  const target = term.trim().toLowerCase()
  if (!target) return { next: base, removed: false }
  const next = base.filter((item) => item.toLowerCase() !== target)
  return { next, removed: next.length < base.length }
}

export function messageFor(code: string): string {
  return MESSAGES[code] ?? "Something went wrong. Please try again."
}

export function needsPaywall(code: string): boolean {
  return code === "quota_exhausted"
}

export function isExhausted(status: Status | null | undefined): boolean {
  return Boolean(status && status.plan === "free" && status.remainingSeconds <= 0)
}

export async function fetchStatus(base: string, installId: string, fetchImpl: typeof fetch = fetch): Promise<Status> {
  const body = await call(fetchImpl, `${base}/v1/status`, { headers: { "X-Install-Id": installId } })
  if (!isStatus(body)) throw new ApiError("bad_response", messageFor("bad_response"))
  return body
}

export async function transcribeAudio(
  base: string,
  installId: string,
  audio: Blob,
  fetchImpl: typeof fetch = fetch,
  vocabulary: string[] = [],
): Promise<Transcript> {
  if (audio.size === 0) throw new ApiError("empty_audio", messageFor("empty_audio"))
  const vocab = normalizeVocabulary(vocabulary)
  const headers: Record<string, string> = {
    "X-Install-Id": installId,
    "Content-Type": audio.type || "audio/webm",
  }
  if (vocab.length > 0) headers["X-SayEase-Vocab"] = encodeURIComponent(vocab.join(", "))
  const body = (await call(fetchImpl, `${base}/v1/transcribe`, {
    method: "POST",
    headers,
    body: audio,
  })) as { text?: unknown; seconds?: unknown; status?: unknown }
  if (typeof body.text !== "string" || !isStatus(body.status)) throw new ApiError("bad_response", messageFor("bad_response"))
  return { text: body.text.trim(), seconds: typeof body.seconds === "number" ? body.seconds : 0, status: body.status }
}

export type RewriteResult = { text: string; status: Status }

export async function rewriteText(
  base: string,
  installId: string,
  text: string,
  mode: string,
  fetchImpl: typeof fetch = fetch,
  options: { style?: string; vocabulary?: string[] } = {},
): Promise<RewriteResult> {
  const trimmed = text.trim()
  if (!trimmed) throw new ApiError("empty_text", messageFor("empty_text"))
  const payload: Record<string, unknown> = { text: trimmed, mode }
  const style = typeof options.style === "string" ? options.style.trim().slice(0, 300) : ""
  if (style) payload.style = style
  const vocabulary = normalizeVocabulary(options.vocabulary)
  if (vocabulary.length > 0) payload.vocabulary = vocabulary
  const body = (await call(fetchImpl, `${base}/v1/rewrite`, {
    method: "POST",
    headers: { "X-Install-Id": installId, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  })) as { text?: unknown; status?: unknown }
  if (typeof body.text !== "string" || !isStatus(body.status)) throw new ApiError("bad_response", messageFor("bad_response"))
  return { text: body.text.trim(), status: body.status }
}

async function call(fetchImpl: typeof fetch, url: string, init: RequestInit): Promise<unknown> {
  let response: Response
  try {
    response = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
  } catch (error) {
    const code = error instanceof DOMException && error.name === "TimeoutError" ? "timeout" : "offline"
    throw new ApiError(code, messageFor(code))
  }
  const body = (await response.json().catch(() => ({}))) as { error?: unknown; message?: unknown; status?: unknown }
  if (response.ok) return body
  const code = typeof body.error === "string" ? body.error : `http_${response.status}`
  const message = typeof body.message === "string" && body.message ? body.message : messageFor(code)
  throw new ApiError(code, message, isStatus(body.status) ? body.status : undefined)
}

export function isStatus(value: unknown): value is Status {
  if (typeof value !== "object" || value === null) return false
  const status = value as Status
  return (
    (status.plan === "free" || status.plan === "pro") &&
    typeof status.remainingSeconds === "number" &&
    typeof status.freeSeconds === "number" &&
    Array.isArray(status.plans)
  )
}

export function minutesLeft(status: Status): number {
  return Math.max(0, Math.floor(status.remainingSeconds / 60))
}
