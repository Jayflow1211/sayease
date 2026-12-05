import { addVocabularyTerm, ApiError, fetchStatus, isExhausted, isStatus, messageFor, needsPaywall, normalizeReviewStats, normalizeVocabulary, removeVocabularyTerm, rewriteText, type Status } from "./api.js"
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

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "toggle-dictation") void toggleDictationCommand(tab)
})

async function toggleDictationCommand(commandTab?: chrome.tabs.Tab): Promise<void> {
  let tab = commandTab
  if (!tab?.id) {
    const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
    tab = active
  }
  if (tab?.id !== undefined) {
    try {
      const reply = (await chrome.tabs.sendMessage(tab.id, { target: "content", action: "toggle-dictation" })) as { handled?: unknown } | undefined
      if (reply?.handled === true) return
    } catch {
      // Tab cannot receive content messages (e.g. chrome:// or restricted page); fall through to side panel
    }
  }
  await openPanel(tab?.windowId)
  void chrome.runtime.sendMessage({ target: "sidepanel", action: "toggle-dictation" }).catch(() => undefined)
}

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
    case "add-vocab": {
      const stored = await chrome.storage.local.get("vocabulary")
      const { next, added } = addVocabularyTerm(normalizeVocabulary(stored.vocabulary), message.term)
      await chrome.storage.local.set({ vocabulary: next })
      return { ok: true, added }
    }
    case "remove-vocab": {
      const stored = await chrome.storage.local.get("vocabulary")
      const { next, removed } = removeVocabularyTerm(normalizeVocabulary(stored.vocabulary), message.term)
      await chrome.storage.local.set({ vocabulary: next })
      return { ok: true, removed }
    }
    case "rewrite": {
      const stored = await chrome.storage.local.get(["myStyle", "vocabulary"])
      const style = typeof stored.myStyle === "string" ? stored.myStyle.trim().slice(0, 300) : ""
      const vocabulary = normalizeVocabulary(stored.vocabulary)
      if (message.mode === "my_style" && !style) {
        return { ok: false, error: messageFor("missing_style"), code: "missing_style" }
      }
      try {
        const result = await rewriteText(API_BASE, await installId(), message.text, message.mode, fetch, {
          style: message.mode === "my_style" ? style : undefined,
          vocabulary,
        })
        await saveStatus(result.status)
        await bumpReviewStat("polishes")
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
      const storedVocab = await chrome.storage.local.get("vocabulary")
      const vocabulary = normalizeVocabulary(storedVocab.vocabulary)
      const stopped = asOffscreenResponse(
        await chrome.runtime.sendMessage({ target: "offscreen", action: "stop", owner, api: API_BASE, installId: await installId(), vocabulary }),
      )
      if (stopped.status) await saveStatus(stopped.status)
      if (!stopped.ok) {
        if (stopped.code && needsPaywall(stopped.code)) await openPanel(windowId)
        return stopped
      }
      if (!stopped.text) return { ok: false, error: "No speech recognized" }
      await remember(stopped.text, stopped.elapsedMs ?? 0)
      await bumpReviewStat("dictations")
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

async function bumpReviewStat(kind: "dictations" | "polishes"): Promise<void> {
  const stored = await chrome.storage.local.get("reviewStats")
  const stats = normalizeReviewStats(stored.reviewStats)
  if (stats.dismissed) return
  stats[kind] += 1
  await chrome.storage.local.set({ reviewStats: stats })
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
