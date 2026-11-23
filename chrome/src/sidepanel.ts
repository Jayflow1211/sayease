import { isExhausted, isStatus, minutesLeft, type Plan, type Status } from "./api.js"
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
const plans = element<HTMLDivElement>("plans")
const licenseArea = element<HTMLDivElement>("license-area")
const licenseLink = element<HTMLButtonElement>("license-link")
const licenseForm = element<HTMLFormElement>("license-form")
const licenseKey = element<HTMLInputElement>("license-key")
const licenseMessage = element<HTMLParagraphElement>("license-message")
const contact = element<HTMLAnchorElement>("contact")

let status: Status | null = null
let host: string | null = null
let plansOpen = false
let recordState: "idle" | "recording" | "busy" = "idle"
let pollTimer = 0
let pollUntil = 0

contact.textContent = CONTACT_EMAIL
contact.href = `mailto:${CONTACT_EMAIL}`

menuButton.addEventListener("click", (event) => {
  event.stopPropagation()
  setMenu(menu.hidden)
})
document.addEventListener("click", (event) => {
  if (!menu.hidden && !menu.contains(event.target as Node)) setMenu(false)
})
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") setMenu(false)
})
menu.addEventListener("click", (event) => {
  const choice = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-menu]")?.dataset.menu
  setMenu(false)
  if (choice === "microphone") void chrome.runtime.openOptionsPage()
  if (choice === "privacy") void chrome.tabs.create({ url: PRIVACY_URL })
  if (choice === "license") openLicenseForm()
})
avatar.addEventListener("click", () => {
  plansOpen = true
  render()
  planCard.scrollIntoView({ behavior: "smooth", block: "center" })
})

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

element<HTMLButtonElement>("see-plans").addEventListener("click", () => {
  plansOpen = !plansOpen
  render()
})
element<HTMLButtonElement>("retry").addEventListener("click", () => void refresh())
licenseLink.addEventListener("click", openLicenseForm)
licenseForm.addEventListener("submit", (event) => {
  event.preventDefault()
  void submitLicense()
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
})
chrome.tabs.onActivated.addListener(() => void loadSite())
chrome.tabs.onUpdated.addListener((_tabId, info) => {
  if (info.status === "complete") void loadSite()
})
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void refresh()
})

void chrome.storage.local.get("status").then((stored) => {
  if (isStatus(stored.status) && !status) {
    status = stored.status
    render()
  }
})
void refresh()
void loadSite()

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

  const offerPlans = !pro && (exhausted || plansOpen)
  plans.hidden = !offerPlans
  licenseArea.hidden = pro || !(exhausted || plansOpen)
  if (offerPlans) renderPlans(status.plans)
}

function renderPlans(list: Plan[]): void {
  plans.replaceChildren(
    ...list.map((plan) => {
      const button = document.createElement("button")
      button.type = "button"
      button.className = `plan-option${plan.id === "yearly" ? " featured" : ""}`
      button.dataset.plan = plan.id
      const name = document.createElement("span")
      name.className = "name"
      name.textContent = plan.label
      if (plan.id === "yearly") {
        const badge = document.createElement("span")
        badge.className = "badge"
        badge.textContent = "Best value"
        name.append(badge)
      }
      const price = document.createElement("span")
      price.className = "price"
      const period = document.createElement("span")
      period.className = "period"
      period.textContent = plan.period === "once" ? " once" : plan.period
      price.append(plan.price, period)
      button.append(name, price)
      button.addEventListener("click", () => {
        void chrome.tabs.create({ url: plan.url })
        startPolling()
      })
      return button
    }),
  )
}

function renderError(text: string): void {
  show("error")
  planErrorText.textContent = text
  plans.hidden = true
  licenseArea.hidden = true
}

function show(name: keyof typeof sections): void {
  for (const [key, section] of Object.entries(sections)) section.hidden = key !== name
}

function openLicenseForm(): void {
  plansOpen = true
  render()
  if (status?.plan === "pro") licenseArea.hidden = false
  licenseForm.hidden = false
  licenseKey.focus()
  planCard.scrollIntoView({ behavior: "smooth", block: "center" })
}

async function submitLicense(): Promise<void> {
  const value = licenseKey.value.trim()
  if (!value) {
    licenseMessage.textContent = "Paste the license key from your receipt email."
    return
  }
  licenseMessage.textContent = "Checking…"
  const result = await send({ target: "sw", action: "license", licenseKey: value })
  if (result.ok && result.status) {
    status = result.status
    licenseKey.value = ""
    licenseMessage.textContent = ""
    licenseForm.hidden = true
    render()
  } else if (!result.ok) {
    licenseMessage.textContent = result.error
  }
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
