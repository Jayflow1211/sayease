import { addVocabularyTerm, isExhausted, isStatus, minutesLeft, normalizeReviewStats, normalizeVocabulary, shouldShowReviewPrompt, STORE_REVIEW_URL, type Status } from "./api.js"
import { CONTACT_EMAIL, PRIVACY_URL } from "./config.js"
import type { SwRequest, SwResponse } from "./protocol.js"

const POLL_MS = 5_000
const POLL_FOR_MS = 15 * 60_000

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id)
  if (!found) throw new Error(`Side panel is missing #${id}`)
  return found as T
}

const menuButton = element<HTMLButtonElement>("menu-button")
const menu = element<HTMLDivElement>("menu")
const avatar = element<HTMLButtonElement>("avatar")
const avatarLetter = element<HTMLSpanElement>("avatar-letter")
const avatarEmail = element<HTMLSpanElement>("avatar-email")
const siteName = element<HTMLSpanElement>("site-name")
const siteToggle = element<HTMLInputElement>("site-toggle")
const record = element<HTMLButtonElement>("record")
const recordLabel = element<HTMLSpanElement>("record-label")
const transcript = element<HTMLTextAreaElement>("transcript")
const recordError = element<HTMLParagraphElement>("record-error")
const planCard = element<HTMLElement>("plan")
const sections = {
  loading: element<HTMLElement>("plan-loading"),
  free: element<HTMLElement>("plan-free"),
  paywall: element<HTMLElement>("plan-paywall"),
  pro: element<HTMLElement>("plan-pro"),
  error: element<HTMLElement>("plan-error"),
}
const minutesLeftText = element<HTMLSpanElement>("minutes-left")
const paywallTitle = element<HTMLParagraphElement>("paywall-title")
const barFill = element<HTMLSpanElement>("bar-fill")
const proMeta = element<HTMLSpanElement>("pro-meta")
const planErrorText = element<HTMLParagraphElement>("plan-error-text")
const upgrade = element<HTMLButtonElement>("upgrade")
const shortcutKey = element<HTMLElement>("shortcut-key")
const shortcutEdit = element<HTMLButtonElement>("shortcut-edit")
const personalize = element<HTMLDetailsElement>("personalize")
const personalizeBadge = element<HTMLSpanElement>("personalize-badge")
const myStyleInput = element<HTMLTextAreaElement>("my-style-input")
const styleSaved = element<HTMLSpanElement>("style-saved")
const vocabForm = element<HTMLFormElement>("vocab-form")
const vocabInput = element<HTMLInputElement>("vocab-input")
const vocabList = element<HTMLDivElement>("vocab-list")
const reviewCard = element<HTMLElement>("review-card")
const reviewRate = element<HTMLButtonElement>("review-rate")
const reviewDismiss = element<HTMLButtonElement>("review-dismiss")
const contact = element<HTMLAnchorElement>("contact")

let status: Status | null = null
let host: string | null = null
let recordState: "idle" | "recording" | "busy" = "idle"
let pollTimer = 0
let pollUntil = 0
let styleSaveTimer = 0
let styleSavedTimer = 0
let vocabulary: string[] = []

contact.textContent = CONTACT_EMAIL
contact.href = `mailto:${CONTACT_EMAIL}`

menuButton.addEventListener("click", (event) => {
  event.stopPropagation()
  setMenu(menu.hidden)
})
document.addEventListener("click", (event) => {
  if (!menu.hidden && !menu.contains(event.target as Node)) setMenu(false)
})
let rightAltArmed = false
let rightAltAt = 0

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    setMenu(false)
    return
  }
  if (event.code === "AltRight") {
    if (event.repeat) return
    const altGraph = event.getModifierState("AltGraph")
    if (event.shiftKey || event.metaKey || (event.ctrlKey && !altGraph)) {
      rightAltArmed = false
      return
    }
    rightAltArmed = true
    rightAltAt = Date.now()
    event.preventDefault()
    return
  }
  if (rightAltArmed && !(event.code === "ControlLeft" && event.getModifierState("AltGraph"))) {
    rightAltArmed = false
  }
}, true)

window.addEventListener("keyup", (event) => {
  if (event.code !== "AltRight" || !rightAltArmed) return
  rightAltArmed = false
  if (Date.now() - rightAltAt > 1_200) return
  event.preventDefault()
  if (recordState === "idle") void startRecording()
  else if (recordState === "recording") void stopRecording()
}, true)

window.addEventListener("blur", () => {
  rightAltArmed = false
})
menu.addEventListener("click", (event) => {
  const choice = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-menu]")?.dataset.menu
  setMenu(false)
  if (choice === "microphone") void chrome.runtime.openOptionsPage()
  if (choice === "shortcut") void openShortcuts()
  if (choice === "privacy") void chrome.tabs.create({ url: PRIVACY_URL })
})
avatar.addEventListener("click", () => {
  render()
  planCard.scrollIntoView({ behavior: "smooth", block: "center" })
})

shortcutEdit.addEventListener("click", () => void openShortcuts())
myStyleInput.addEventListener("input", () => {
  window.clearTimeout(styleSaveTimer)
  styleSaveTimer = window.setTimeout(() => void saveStyle(myStyleInput.value), 350)
})
myStyleInput.addEventListener("blur", () => {
  window.clearTimeout(styleSaveTimer)
  void saveStyle(myStyleInput.value)
})
personalize.addEventListener("click", (event) => {
  const preset = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>("[data-style]")
  if (!preset?.dataset.style) return
  myStyleInput.value = preset.dataset.style
  void saveStyle(myStyleInput.value)
})
vocabForm.addEventListener("submit", (event) => {
  event.preventDefault()
  const raw = vocabInput.value.trim()
  if (!raw) return
  const { next } = addVocabularyTerm(vocabulary, raw)
  vocabInput.value = ""
  vocabulary = next
  renderPersonalize()
  void chrome.storage.local.set({ vocabulary: next })
})
vocabList.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>("[data-remove-term]")
  const term = button?.dataset.removeTerm
  if (!term) return
  vocabulary = vocabulary.filter((item) => item !== term)
  renderPersonalize()
  void chrome.storage.local.set({ vocabulary })
})
reviewRate.addEventListener("click", () => {
  void dismissReviewPrompt()
  void chrome.tabs.create({ url: STORE_REVIEW_URL })
})
reviewDismiss.addEventListener("click", () => void dismissReviewPrompt())

siteToggle.addEventListener("change", () => {
  if (!host) return
  const site = host
  const enabled = siteToggle.checked
  void chrome.storage.local.get("disabledSites").then((stored) => {
    const current = Array.isArray(stored.disabledSites) ? stored.disabledSites.filter((item): item is string => typeof item === "string") : []
    const next = enabled ? current.filter((item) => item !== site) : [...new Set([...current, site])]
    return chrome.storage.local.set({ disabledSites: next })
  })
})

record.addEventListener("click", () => {
  if (recordState === "idle") void startRecording()
  else if (recordState === "recording") void stopRecording()
})

element<HTMLButtonElement>("see-plans").addEventListener("click", () => openPricing())
upgrade.addEventListener("click", () => openPricing())
element<HTMLButtonElement>("retry").addEventListener("click", () => void refresh())

chrome.runtime.onMessage.addListener((message) => {
  const candidate = message as { target?: unknown; action?: unknown } | null
  if (candidate?.target !== "sidepanel") return
  if (candidate.action === "toggle-dictation") {
    if (recordState === "idle") void startRecording()
    else if (recordState === "recording") void stopRecording()
    return
  }
  if (candidate.action === "focus-style") {
    personalize.open = true
    personalize.scrollIntoView({ behavior: "smooth", block: "center" })
    myStyleInput.focus()
  }
})

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return
  if ("status" in changes && isStatus(changes.status.newValue)) {
    status = changes.status.newValue
    render()
  }
  if ("takes" in changes) {
    const takes = changes.takes.newValue
    const latest = Array.isArray(takes) ? (takes[0] as { text?: unknown } | undefined) : undefined
    if (typeof latest?.text === "string") transcript.value = latest.text
  }
  if ("disabledSites" in changes) void loadSite()
  if ("reviewStats" in changes) reviewCard.hidden = !shouldShowReviewPrompt(changes.reviewStats.newValue)
  if ("vocabulary" in changes) {
    vocabulary = normalizeVocabulary(changes.vocabulary.newValue)
    renderPersonalize()
  }
  if ("myStyle" in changes && typeof changes.myStyle.newValue === "string" && document.activeElement !== myStyleInput) {
    myStyleInput.value = changes.myStyle.newValue
    renderPersonalize()
  }
})
chrome.tabs.onActivated.addListener(() => void loadSite())
chrome.tabs.onUpdated.addListener((_tabId, info) => {
  if (info.status === "complete") void loadSite()
})
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    void refresh()
    void loadShortcut()
  }
})

void chrome.storage.local.get(["status", "reviewStats", "myStyle", "vocabulary"]).then((stored) => {
  if (isStatus(stored.status) && !status) {
    status = stored.status
    render()
  }
  reviewCard.hidden = !shouldShowReviewPrompt(stored.reviewStats)
  if (typeof stored.myStyle === "string") myStyleInput.value = stored.myStyle
  vocabulary = normalizeVocabulary(stored.vocabulary)
  renderPersonalize()
})
void refresh()
void loadSite()
void loadShortcut()

async function saveStyle(value: string): Promise<void> {
  const cleaned = value.trim().slice(0, 300)
  await chrome.storage.local.set({ myStyle: cleaned })
  renderPersonalize()
  styleSaved.hidden = false
  window.clearTimeout(styleSavedTimer)
  styleSavedTimer = window.setTimeout(() => {
    styleSaved.hidden = true
  }, 1_600)
}

function renderPersonalize(): void {
  const hasStyle = myStyleInput.value.trim().length > 0
  const parts: string[] = []
  if (hasStyle) parts.push("Style on")
  if (vocabulary.length > 0) parts.push(`${vocabulary.length} ${vocabulary.length === 1 ? "word" : "words"}`)
  personalizeBadge.textContent = parts.join(" · ")

  vocabList.replaceChildren()
  for (const term of vocabulary) {
    const chip = document.createElement("span")
    chip.className = "vocab-chip"
    const text = document.createElement("span")
    text.textContent = term
    const remove = document.createElement("button")
    remove.type = "button"
    remove.className = "vocab-remove"
    remove.dataset.removeTerm = term
    remove.setAttribute("aria-label", `Remove ${term}`)
    remove.textContent = "×"
    chip.append(text, remove)
    vocabList.append(chip)
  }
}

async function dismissReviewPrompt(): Promise<void> {
  reviewCard.hidden = true
  const stored = await chrome.storage.local.get("reviewStats")
  const stats = normalizeReviewStats(stored.reviewStats)
  stats.dismissed = true
  await chrome.storage.local.set({ reviewStats: stats })
}

async function startRecording(): Promise<void> {
  showRecordError("")
  setRecordState("recording")
  const result = await send({ target: "sw", action: "start" })
  if (!result.ok) {
    setRecordState("idle")
    showRecordError(result.error)
    if (result.code === "quota_exhausted") planCard.scrollIntoView({ behavior: "smooth", block: "center" })
  }
}

async function stopRecording(): Promise<void> {
  setRecordState("busy")
  const result = await send({ target: "sw", action: "stop" })
  setRecordState("idle")
  if (result.ok && result.text) transcript.value = result.text
  if (!result.ok) showRecordError(result.error)
}

function setRecordState(next: typeof recordState): void {
  recordState = next
  record.classList.toggle("recording", next === "recording")
  record.classList.toggle("busy", next === "busy")
  record.disabled = next === "busy"
  recordLabel.textContent = next === "recording" ? "Stop Recording" : next === "busy" ? "Transcribing…" : "Start Recording"
}

function showRecordError(text: string): void {
  recordError.textContent = text
  recordError.hidden = !text
}

async function refresh(): Promise<void> {
  const result = await send({ target: "sw", action: "status" })
  if (result.ok && result.status) {
    status = result.status
    render()
    if (status.plan === "pro") stopPolling()
  } else if (!result.ok && !status) {
    renderError(result.error)
  }
}

function render(): void {
  if (!status) return
  const exhausted = isExhausted(status)
  const pro = status.plan === "pro"
  show(pro ? "pro" : exhausted ? "paywall" : "free")

  if (pro) {
    proMeta.textContent = status.lifetime ? "Lifetime" : status.proUntil ? `Active until ${formatDate(status.proUntil)}` : "Active"
  } else {
    const total = Math.round(status.freeSeconds / 60)
    paywallTitle.textContent = `You've used your ${total} free minutes`
    minutesLeftText.textContent = `${minutesLeft(status)} of ${total} min left`
    barFill.style.width = `${Math.max(0, Math.min(100, (status.remainingSeconds / status.freeSeconds) * 100))}%`
  }

  upgrade.hidden = pro
  renderAvatar(status.email)
}

async function openShortcuts(): Promise<void> {
  await chrome.tabs.create({ url: "chrome://extensions/shortcuts" })
}

function defaultShortcutLabel(): string {
  return /mac/i.test(navigator.platform) ? "Right Option" : "Right Alt"
}

async function loadShortcut(): Promise<void> {
  const fallback = defaultShortcutLabel()
  try {
    const commands = await chrome.commands.getAll()
    const toggle = commands.find((cmd) => cmd.name === "toggle-dictation")
    const custom = toggle?.shortcut?.trim() ?? ""
    shortcutKey.textContent = custom || fallback
    shortcutKey.classList.remove("unset")
  } catch {
    shortcutKey.textContent = fallback
    shortcutKey.classList.remove("unset")
  }
}

async function openPricing(): Promise<void> {
  const stored = await chrome.storage.local.get("installId")
  const installId = typeof stored.installId === "string" ? stored.installId : ""
  const url = new URL(chrome.runtime.getURL("pricing.html"))
  if (installId) url.searchParams.set("install_id", installId)
  await chrome.tabs.create({ url: url.toString() })
  startPolling()
}

function renderAvatar(email: string | undefined): void {
  const known = typeof email === "string" && email.includes("@")
  avatarLetter.hidden = !known
  avatarEmail.hidden = !known
  avatar.querySelector("svg")?.toggleAttribute("hidden", known)
  if (!known) {
    avatar.setAttribute("aria-label", "Your plan")
    avatar.removeAttribute("title")
    return
  }
  const first = Array.from(email)[0] ?? ""
  avatarLetter.textContent = /^[a-z]$/i.test(first) ? first.toUpperCase() : first
  avatarEmail.textContent = email
  avatar.setAttribute("aria-label", email)
  avatar.title = email
}

function renderError(text: string): void {
  show("error")
  planErrorText.textContent = text
}

function show(name: keyof typeof sections): void {
  for (const [key, section] of Object.entries(sections)) section.hidden = key !== name
}

function startPolling(): void {
  pollUntil = Date.now() + POLL_FOR_MS
  if (pollTimer) return
  pollTimer = window.setInterval(() => {
    if (Date.now() > pollUntil) stopPolling()
    else void refresh()
  }, POLL_MS)
}

function stopPolling(): void {
  window.clearInterval(pollTimer)
  pollTimer = 0
}

async function loadSite(): Promise<void> {
  host = null
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    if (tab?.id !== undefined) {
      const reply = (await chrome.tabs.sendMessage(tab.id, { target: "content", action: "host" }, { frameId: 0 })) as { host?: unknown } | undefined
      if (typeof reply?.host === "string" && reply.host) host = reply.host
    }
  } catch {
    host = null
  }
  if (!host) {
    siteName.textContent = "SayEase can't run on this page"
    siteName.classList.add("unavailable")
    siteToggle.disabled = true
    siteToggle.checked = false
    return
  }
  const stored = await chrome.storage.local.get("disabledSites")
  const disabled = Array.isArray(stored.disabledSites) && stored.disabledSites.includes(host)
  siteName.textContent = host.charAt(0).toUpperCase() + host.slice(1)
  siteName.classList.remove("unavailable")
  siteToggle.disabled = false
  siteToggle.checked = !disabled
}

function setMenu(open: boolean): void {
  menu.hidden = !open
  menuButton.setAttribute("aria-expanded", String(open))
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
}

async function send(message: SwRequest): Promise<SwResponse> {
  try {
    const response = (await chrome.runtime.sendMessage(message)) as SwResponse | undefined
    if (response && typeof response === "object" && "ok" in response) return response
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "SayEase is not responding" }
  }
  return { ok: false, error: "SayEase is not responding" }
}
