import { fetchStatus } from "./api.js"
import { API_BASE, CONTACT_EMAIL } from "./config.js"

const installId = new URLSearchParams(location.search).get("install_id") ?? ""
const messageEl = document.querySelector<HTMLElement>("#message")
const usageEl = document.querySelector<HTMLElement>("#usage")
const discountEl = document.querySelector<HTMLAnchorElement>("#discount-link")
const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>("button[data-plan]"))
if (!messageEl || !usageEl || !discountEl || buttons.length !== 3) throw new Error("Pricing page is missing its layout")
const message: HTMLElement = messageEl
const usage: HTMLElement = usageEl
const discount: HTMLAnchorElement = discountEl

discount.href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Disability discount")}`

if (!installId) {
  document.body.classList.add("locked")
  usage.hidden = true
  message.textContent = "Open this page from the SayEase side panel."
  for (const button of buttons) button.disabled = true
} else {
  void loadUsage()
}

for (const button of buttons) {
  button.addEventListener("click", () => {
    const plan = button.dataset.plan
    if (plan) void choose(plan, button)
  })
}

async function loadUsage(): Promise<void> {
  try {
    const status = await fetchStatus(API_BASE, installId)
    const seconds = typeof status.usedSeconds === "number" ? status.usedSeconds : 0
    usage.textContent = `Recording time used: ${formatUsed(seconds)}`
  } catch {
    usage.textContent = "Recording time used: unavailable"
  }
}

function formatUsed(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const remain = seconds % 60
  const unit = (count: number, name: string) => `${count} ${name}${count === 1 ? "" : "s"}`
  return `${unit(hours, "hour")}, ${unit(minutes, "minute")}, and ${unit(remain, "second")}`
}

async function choose(plan: string, button: HTMLButtonElement): Promise<void> {
  const label = button.dataset.label ?? "Choose this plan"
  message.textContent = ""
  for (const item of buttons) item.disabled = true
  button.classList.add("waiting")
  button.textContent = "Please wait..."
  try {
    const response = await fetch(`${API_BASE}/v1/checkout`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Install-Id": installId },
      body: JSON.stringify({ plan }),
      signal: AbortSignal.timeout(20_000),
    })
    const body = (await response.json().catch(() => ({}))) as { url?: unknown }
    if (!response.ok || typeof body.url !== "string") {
      fail(button, label)
      return
    }
    location.href = body.url
  } catch {
    fail(button, label)
  }
}

function fail(button: HTMLButtonElement, label: string): void {
  message.textContent = "Checkout could not be opened. Please try again."
  button.textContent = label
  button.classList.remove("waiting")
  if (document.body.classList.contains("locked")) return
  for (const item of buttons) item.disabled = false
}
