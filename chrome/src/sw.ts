import { ApiError, activateLicense, fetchStatus, isExhausted, isStatus, messageFor, needsPaywall, rewriteText, type Status } from "./api.js"
import { API_BASE } from "./config.js"
import { asOffscreenResponse, isOffscreenRequest, isSwRequest, type SwRequest, type SwResponse } from "./protocol.js"

const MAX_TAKES = 30

type Take = {
  id: string
  text: string
  elapsedMs: number
  createdAt: number
  systemText: string
}

let offscreenReady: Promise<void> | null = null
let cachedStatus: Status | null = null

void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => undefined)

chrome.runtime.onInstalled.addListener((details) => {
  void installId()
  if (details.reason === "install") void chrome.tabs.create({ url: chrome.runtime.getURL("options.html?welcome") })
})

chrome.runtime.onStartup.addListener(() => {
  void refreshStatus().catch(() => undefined)
})

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (isOffscreenRequest(message) || !isSwRequest(message)) return
  const owner = `${sender.tab?.id ?? "none"}:${sender.frameId ?? 0}`
  void handle(message, owner, sender.tab?.windowId)
    .then((result) => sendResponse(result))
    .catch((error: unknown) => sendResponse(failure(error)))
  return true
})

async function handle(message: SwRequest, owner: string, windowId: number | undefined): Promise<SwResponse> {
  switch (message.action) {
    case "options":
      await chrome.runtime.openOptionsPage()
      return { ok: true }
    case "panel":
      await openPanel(windowId)
      return { ok: true }
    case "status":
      return { ok: true, status: await refreshStatus() }
    case "license": {
      const status = await activateLicense(API_BASE, await installId(), message.licenseKey)
      await saveStatus(status)
      return { ok: true, status }
    }
    case "rewrite": {
      // Reserved entry point for future My Style customization.
      if (message.mode === "my_style") {
        return { ok: false, error: messageFor("style_not_implemented"), code: "style_not_implemented" }
      }
      try {
        const result = await rewriteText(API_BASE, await installId(), message.text, message.mode)
        await saveStatus(result.status)
        return { ok: true, text: result.text, status: result.status }
      } catch (error) {
        if (error instanceof ApiError) {
          if (error.status) await saveStatus(error.status)
          if (needsPaywall(error.code)) await openPanel(windowId)
        }
        throw error
      }
    }
    case "cancel":
      if (await chrome.offscreen.hasDocument()) await chrome.runtime.sendMessage({ target: "offscreen", action: "cancel", owner })
      return { ok: true }
    case "start": {
      const known = cachedStatus ?? (await readStatus())
      if (isExhausted(known)) {
        await openPanel(windowId)
        void refreshStatus().catch(() => undefined)
        return { ok: false, error: messageFor("quota_exhausted"), code: "quota_exhausted", status: known ?? undefined }
      }
      await ensureOffscreen()
      const started = asOffscreenResponse(await chrome.runtime.sendMessage({ target: "offscreen", action: "start", owner }))
      return started.ok ? { ok: true } : started
    }
    case "stop": {
      await ensureOffscreen()
      const stopped = asOffscreenResponse(
        await chrome.runtime.sendMessage({ target: "offscreen", action: "stop", owner, api: API_BASE, installId: await installId() }),
      )
      if (stopped.status) await saveStatus(stopped.status)
      if (!stopped.ok) {
        if (stopped.code && needsPaywall(stopped.code)) await openPanel(windowId)
        return stopped
      }
      if (!stopped.text) return { ok: false, error: "No speech recognized" }
      await remember(stopped.text, stopped.elapsedMs ?? 0)
      return { ok: true, text: stopped.text, status: stopped.status }
    }
  }
}

async function openPanel(windowId: number | undefined): Promise<void> {
  try {
    await chrome.sidePanel.open({ windowId: windowId ?? (await chrome.windows.getCurrent()).id })
  } catch (error) {
    console.warn(`SayEase: side panel did not open, using a tab: ${error instanceof Error ? error.message : error}`)
    await chrome.tabs.create({ url: chrome.runtime.getURL("sidepanel.html") })
  }
}

async function installId(): Promise<string> {
  const stored = await chrome.storage.local.get("installId")
  if (typeof stored.installId === "string" && stored.installId) return stored.installId
  const id = crypto.randomUUID()
  await chrome.storage.local.set({ installId: id })
  return id
}

async function refreshStatus(): Promise<Status> {
  const status = await fetchStatus(API_BASE, await installId())
  await saveStatus(status)
  return status
}

async function readStatus(): Promise<Status | null> {
  const stored = await chrome.storage.local.get("status")
  cachedStatus = isStatus(stored.status) ? stored.status : null
  return cachedStatus
}

async function saveStatus(status: Status): Promise<void> {
  cachedStatus = status
  await chrome.storage.local.set({ status })
}

function failure(error: unknown): SwResponse {
  if (error instanceof ApiError) return { ok: false, error: error.message, code: error.code, status: error.status }
  return { ok: false, error: error instanceof Error && error.message ? error.message : "Something went wrong" }
}

async function ensureOffscreen(): Promise<void> {
  if (await chrome.offscreen.hasDocument()) return
  if (!offscreenReady) {
    offscreenReady = chrome.offscreen
      .createDocument({
        url: chrome.runtime.getURL("offscreen.html"),
        reasons: ["USER_MEDIA"],
        justification: "Record dictation audio from the extension so each website does not ask for the microphone.",
      })
      .finally(() => {
        offscreenReady = null
      })
  }
  await offscreenReady
}

async function remember(text: string, elapsedMs: number): Promise<void> {
  const stored = await chrome.storage.local.get("takes")
  const previous = Array.isArray(stored.takes) ? stored.takes.filter(isTake) : []
  const take: Take = {
    id: crypto.randomUUID(),
    text,
    elapsedMs,
    createdAt: Date.now(),
    systemText: "",
  }
  await chrome.storage.local.set({ takes: [take, ...previous].slice(0, MAX_TAKES) })
}

function isTake(value: unknown): value is Take {
  if (typeof value !== "object" || value === null) return false
  const take = value as Take
  return typeof take.id === "string" && typeof take.text === "string" && typeof take.elapsedMs === "number"
}
