const ENDPOINT = "https://api.groq.com/openai/v1/audio/transcriptions"
const MODEL = "whisper-large-v3-turbo"
const TIMEOUT_MS = 30_000

export type Transcript = { text: string; duration: number }

export async function transcribe(audio: Blob, apiKey: string, fetchImpl: typeof fetch): Promise<Transcript> {
  const body = new FormData()
  body.append("file", audio, "audio.webm")
  body.append("model", MODEL)
  body.append("temperature", "0")
  body.append("response_format", "verbose_json")
  const response = await fetchImpl(ENDPOINT, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}` },
    body,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  const raw = await response.text()
  if (!response.ok) throw new Error(`Groq ${response.status}`)
  const parsed = JSON.parse(raw) as { text?: unknown; duration?: unknown }
  if (typeof parsed.text !== "string") throw new Error("Groq response had no text")
  return { text: parsed.text.trim(), duration: typeof parsed.duration === "number" ? parsed.duration : 0 }
}
