import { fetchStatus, minutesLeft, transcribeAudio } from "/dist/api.js"

const API = "http://127.0.0.1:8787"
const ID_STORAGE = "sayease-test-install-id"
const MAX_RECORDING_MS = 60_000
const params = new URLSearchParams(location.search)
const mode = params.has("fake") ? "fake" : params.has("extension") ? "extension" : "real"
const logEl = document.getElementById("log")
const hint = document.getElementById("hint")
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

document.querySelector(`nav a[data-mode="${mode}"]`).setAttribute("aria-current", "page")

window.__inputs = []
for (const id of ["search", "notes", "mail", "edge"]) {
  document.getElementById(id).addEventListener("input", (event) => {
    window.__inputs.push(`${id}:${event.inputType}`)
    if (mode !== "fake") log(`input event on #${id} (${event.inputType})`)
  })
}

if (mode === "real") setUpRealRecording()
if (mode === "fake") setUpFakeBackend()
if (mode === "extension") {
  hint.textContent = "Uses the SayEase extension installed in Chrome: offscreen recording, service worker and the SayEase API. Reload the extension, then reload this page. Errors appear in DevTools as \"SayEase: ...\"."
} else {
  const script = document.createElement("script")
  script.src = "/dist/content.js"
  document.body.append(script)
}

function setUpRealRecording() {
  hint.textContent = "Records with this page's microphone and sends the audio to the local SayEase API (npm run e2e starts it), using the same widget code as the extension. Turn the extension off for this page, or you will see two widgets."
  const installId = localStorage.getItem(ID_STORAGE) ?? crypto.randomUUID()
  localStorage.setItem(ID_STORAGE, installId)
  document.getElementById("api-row").hidden = false
  document.getElementById("api-url").textContent = API
  const apiStatus = document.getElementById("api-status")
  const showStatus = (status) => {
    apiStatus.textContent = status.plan === "pro" ? "Pro" : `${minutesLeft(status)} free min left`
  }
  fetchStatus(API, installId).then(showStatus, (error) => {
    apiStatus.textContent = error.message
  })

  let current = null

  installChrome(async (message) => {
    if (message.action === "options" || message.action === "panel") {
      log(`The extension would open ${message.action === "panel" ? "the side panel" : "microphone setup"} here.`)
      return { ok: true }
    }
    if (message.action === "cancel") {
      discard()
      log("Recording cancelled.")
      return { ok: true }
    }
    if (message.action === "start") {
      try {
        await start()
        log("Recording started. Speak now, then tap the red dot.")
        return { ok: true }
      } catch (error) {
        return failed("Microphone", error)
      }
    }
    if (!current) return { ok: false, error: "Not recording" }
    const recording = current
    current = null
    clearTimeout(recording.capTimer)
    if (recording.recorder.state !== "inactive") recording.recorder.stop()
    const audio = await recording.audio
    const seconds = ((performance.now() - recording.startedAt) / 1000).toFixed(1)
    log(`Recorded ${seconds} s (${Math.round(audio.size / 1024)} KB). Transcribing...`)
    const stoppedAt = performance.now()
    try {
      const result = await transcribeAudio(API, installId, audio)
      showStatus(result.status)
      log(`SayEase answered in ${Math.round(performance.now() - stoppedAt)} ms (${result.seconds} s billed): "${result.text}"`)
      return { ok: true, text: result.text }
    } catch (error) {
      if (error.status) showStatus(error.status)
      return failed("Transcription", error)
    }
  })

  async function start() {
    discard()
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    })
    const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "audio/webm"
    const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32_000 })
    const chunks = []
    recorder.addEventListener("dataavailable", (event) => {
      if (event.data.size > 0) chunks.push(event.data)
    })
    const audio = new Promise((resolve) => {
      recorder.addEventListener("stop", () => {
        stream.getTracks().forEach((track) => track.stop())
        resolve(new Blob(chunks, { type: "audio/webm" }))
      }, { once: true })
    })
    recorder.start()
    const capTimer = setTimeout(() => {
      if (recorder.state === "recording") recorder.stop()
    }, MAX_RECORDING_MS)
    current = { recorder, stream, audio, capTimer, startedAt: performance.now() }
  }

  function discard() {
    if (!current) return
    clearTimeout(current.capTimer)
    if (current.recorder.state !== "inactive") current.recorder.stop()
    current.stream.getTracks().forEach((track) => track.stop())
    current = null
  }
}

function setUpFakeBackend() {
  hint.textContent = "Runs scripted checks against the widget with a fake backend that returns fixed text. No microphone or server."
  window.__log = []
  window.__startDelay = 50
  window.__next = { ok: true, text: "Hello there." }
  const realAttach = Element.prototype.attachShadow
  Element.prototype.attachShadow = function (init) {
    const root = realAttach.call(this, { ...init, mode: "open" })
    window.__shadow = root
    return root
  }
  installChrome(async (message) => {
    window.__log.push(message.action)
    if (message.action === "start") await sleep(window.__startDelay)
    if (message.action === "stop") {
      await sleep(300)
      return window.__next
    }
    return { ok: true }
  })
  const button = document.getElementById("run-checks")
  button.hidden = false
  button.addEventListener("click", async () => {
    button.disabled = true
    logEl.textContent = "Running checks, about 15 seconds...\n"
    const { run } = await import(`/e2e/checks.js?${Date.now()}`)
    const results = await run()
    const failures = results.filter((line) => line.startsWith("FAIL")).length
    logEl.textContent = `${results.length - failures} passed, ${failures} failed\n\n${results.join("\n")}\n\nReload the page before running again.`
  })
}

function installChrome(handle) {
  const runtime = { id: "test-page", sendMessage: handle, onMessage: { addListener() {} } }
  const area = {}
  const listeners = []
  const storage = {
    local: {
      get: async (key) => ({ [key]: area[key] }),
      set: async (items) => {
        Object.assign(area, items)
        const changes = Object.fromEntries(Object.entries(items).map(([name, value]) => [name, { newValue: value }]))
        listeners.forEach((listener) => listener(changes, "local"))
      },
    },
    onChanged: { addListener: (listener) => listeners.push(listener) },
  }
  window.__storage = storage
  try {
    Object.defineProperty(window, "chrome", { configurable: true, writable: true, value: { runtime, storage } })
  } catch {
    Object.defineProperty(window.chrome, "runtime", { configurable: true, writable: true, value: runtime })
    Object.defineProperty(window.chrome, "storage", { configurable: true, writable: true, value: storage })
  }
}

function failed(stage, error) {
  const message = error instanceof Error && error.message ? error.message : `${stage} failed`
  log(`${stage} error: ${message}`)
  return { ok: false, error: message }
}

function log(line) {
  const time = new Date().toLocaleTimeString()
  logEl.textContent = `${time}  ${line}\n${logEl.textContent}`
}
