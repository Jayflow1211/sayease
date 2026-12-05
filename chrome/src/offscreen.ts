import { ApiError, transcribeAudio } from "./api.js"
import { isOffscreenRequest, type OffscreenRequest, type OffscreenResponse } from "./protocol.js"

const MAX_RECORDING_MS = 180_000

type Recording = {
  owner: string
  recorder: MediaRecorder
  stream: MediaStream
  audio: Promise<Blob>
  capTimer: number
}

let current: Recording | null = null

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!isOffscreenRequest(message)) return
  void handle(message).then(sendResponse, (error: unknown) => sendResponse({ ok: false, error: errorText(error) }))
  return true
})

async function handle(message: OffscreenRequest): Promise<OffscreenResponse> {
  if (message.action === "start") {
    await start(message.owner)
    return { ok: true }
  }
  if (message.action === "cancel") {
    if (current?.owner === message.owner) discard()
    return { ok: true }
  }
  return stopAndTranscribe(message.owner, message.api, message.installId, message.vocabulary)
}

async function start(owner: string): Promise<void> {
  discard()
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  })
  const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "audio/webm"
  const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32_000 })
  const chunks: Blob[] = []
  recorder.addEventListener("dataavailable", (event) => {
    if (event.data.size > 0) chunks.push(event.data)
  })
  const audio = new Promise<Blob>((resolve) => {
    recorder.addEventListener("stop", () => {
      stream.getTracks().forEach((track) => track.stop())
      resolve(new Blob(chunks, { type: "audio/webm" }))
    }, { once: true })
  })
  recorder.start()
  const capTimer = window.setTimeout(() => {
    if (recorder.state === "recording") recorder.stop()
  }, MAX_RECORDING_MS)
  current = { owner, recorder, stream, audio, capTimer }
}

async function stopAndTranscribe(owner: string, api: string, installId: string, vocabulary?: string[]): Promise<OffscreenResponse> {
  const recording = current
  if (!recording || recording.owner !== owner) return { ok: false, error: "Not recording" }
  current = null
  window.clearTimeout(recording.capTimer)
  if (recording.recorder.state !== "inactive") recording.recorder.stop()
  const audio = await recording.audio
  const stoppedAt = performance.now()
  try {
    const result = await transcribeAudio(api, installId, audio, fetch, vocabulary)
    return { ok: true, text: result.text, elapsedMs: Math.round(performance.now() - stoppedAt), status: result.status }
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message, code: error.code, status: error.status }
    throw error
  }
}

function discard(): void {
  const recording = current
  if (!recording) return
  current = null
  window.clearTimeout(recording.capTimer)
  if (recording.recorder.state !== "inactive") recording.recorder.stop()
  recording.stream.getTracks().forEach((track) => track.stop())
}

function errorText(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "Recording failed"
}
