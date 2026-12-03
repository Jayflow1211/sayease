const TIMEOUT_MS = 40_000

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
  style_not_implemented: "My Style is coming soon.",
  audio_too_large: "The recording was too long.",
  empty_audio: "No audio captured",
  license_rejected: "This license key was not accepted.",
  missing_license_key: "Paste the license key from your receipt email.",
  timeout: "SayEase did not answer within 40 seconds. Please try again.",
  offline: "Could not reach SayEase. Check your internet connection.",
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

export async function transcribeAudio(base: string, installId: string, audio: Blob, fetchImpl: typeof fetch = fetch): Promise<Transcript> {
  if (audio.size === 0) throw new ApiError("empty_audio", messageFor("empty_audio"))
  const body = (await call(fetchImpl, `${base}/v1/transcribe`, {
    method: "POST",
    headers: { "X-Install-Id": installId, "Content-Type": audio.type || "audio/webm" },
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
): Promise<RewriteResult> {
  const trimmed = text.trim()
  if (!trimmed) throw new ApiError("empty_text", messageFor("empty_text"))
  const body = (await call(fetchImpl, `${base}/v1/rewrite`, {
    method: "POST",
    headers: { "X-Install-Id": installId, "Content-Type": "application/json" },
    body: JSON.stringify({ text: trimmed, mode }),
  })) as { text?: unknown; status?: unknown }
  if (typeof body.text !== "string" || !isStatus(body.status)) throw new ApiError("bad_response", messageFor("bad_response"))
  return { text: body.text.trim(), status: body.status }
}

export async function activateLicense(base: string, installId: string, licenseKey: string, fetchImpl: typeof fetch = fetch): Promise<Status> {
  const body = await call(fetchImpl, `${base}/v1/license`, {
    method: "POST",
    headers: { "X-Install-Id": installId, "Content-Type": "application/json" },
    body: JSON.stringify({ licenseKey: licenseKey.trim() }),
  })
  if (!isStatus(body)) throw new ApiError("bad_response", messageFor("bad_response"))
  return body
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
