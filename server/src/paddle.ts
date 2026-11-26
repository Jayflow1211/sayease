const INSTALL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const FUTURE_SKEW_MS = 5 * 60_000

export type PaddlePrices = { monthly: string; yearly: string; lifetime: string }

export type PaddleDecision =
  | { action: "ignore"; reason: string }
  | {
      action: "grant"
      installId: string
      proUntil: number | null
      lookupId: string
      priceId: string
      transactionId: string | null
      subscriptionId: string | null
      customerId: string | null
      email: string | null
    }
  | { action: "revoke"; installId: string | null; lookupIds: string[] }

const UNCHANGED = new Set([
  "transaction.created",
  "transaction.updated",
  "transaction.paid",
  "transaction.payment_failed",
  "transaction.past_due",
  "transaction.canceled",
  "subscription.created",
  "subscription.updated",
  "subscription.past_due",
  "subscription.activated",
])

export async function verifyPaddleSignature(body: string, header: string | null, secret: string, now = Date.now()): Promise<boolean> {
  if (!header || !secret) return false
  const fields = new Map<string, string[]>()
  for (const piece of header.split(";")) {
    const separator = piece.indexOf("=")
    if (separator === -1) continue
    const key = piece.slice(0, separator).trim()
    const value = piece.slice(separator + 1).trim()
    fields.set(key, [...(fields.get(key) ?? []), value])
  }
  const timestamp = fields.get("ts")?.[0] ?? ""
  const signatures = fields.get("h1") ?? []
  if (!/^\d+$/.test(timestamp) || signatures.length === 0) return false
  const signedAt = Number(timestamp) * 1000
  if (signedAt > now + FUTURE_SKEW_MS) return false
  const expected = await hmacHex(secret, `${timestamp}:${body}`)
  for (const signature of signatures) if (fixedEqual(expected, signature.toLowerCase())) return true
  return false
}

export function decidePaddleEvent(payload: unknown, prices: PaddlePrices): PaddleDecision {
  const event = asRecord(payload)
  const eventType = typeof event?.event_type === "string" ? event.event_type : ""
  const data = asRecord(event?.data) ?? {}
  if (UNCHANGED.has(eventType)) return { action: "ignore", reason: eventType }
  if (eventType === "transaction.completed") return decideCompleted(data, prices)
  if (eventType === "subscription.canceled") return decideCanceled(data)
  if (eventType === "adjustment.created" || eventType === "adjustment.updated") return decideAdjustment(data)
  return { action: "ignore", reason: eventType || "unknown" }
}

function decideCompleted(data: Record<string, unknown>, prices: PaddlePrices): PaddleDecision {
  const installId = readInstallId(data.custom_data)
  if (!installId) return { action: "ignore", reason: "no_install" }
  const priceId = readPriceId(data.items, prices)
  if (!priceId) return { action: "ignore", reason: "not_our_price" }
  const transactionId = text(data.id)
  const subscriptionId = text(data.subscription_id)
  const lookupId = subscriptionId || transactionId
  if (!lookupId) return { action: "ignore", reason: "no_purchase" }
  const customerId = text(data.customer_id)
  const email = customerEmail(data.customer)
  const grant = { action: "grant" as const, installId, lookupId, priceId, transactionId, subscriptionId, customerId, email }
  if (priceId === prices.lifetime) return { ...grant, proUntil: null }
  const ends = Date.parse(text(asRecord(data.billing_period)?.ends_at) ?? "")
  if (!Number.isFinite(ends)) return { action: "ignore", reason: "missing_period" }
  return { ...grant, proUntil: ends }
}

function decideCanceled(data: Record<string, unknown>): PaddleDecision {
  const lookupIds = [text(data.id)].filter((id): id is string => Boolean(id))
  return { action: "revoke", installId: readInstallId(data.custom_data), lookupIds }
}

function decideAdjustment(data: Record<string, unknown>): PaddleDecision {
  const action = text(data.action)
  const approved = text(data.status) === "approved" && (action === "refund" || action === "chargeback")
  if (!approved) return { action: "ignore", reason: "adjustment_not_final" }
  const lookupIds = [text(data.subscription_id), text(data.transaction_id)].filter((id): id is string => Boolean(id))
  return { action: "revoke", installId: null, lookupIds }
}

function customerEmail(customer: unknown): string | null {
  const email = text(asRecord(customer)?.email)?.trim().toLowerCase() ?? ""
  if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null
  return email
}

function readPriceId(items: unknown, prices: PaddlePrices): string | null {
  if (!Array.isArray(items)) return null
  const ours = new Set([prices.monthly, prices.yearly, prices.lifetime])
  for (const item of items) {
    const id = text(asRecord(asRecord(item)?.price)?.id)
    if (id && ours.has(id)) return id
  }
  return null
}

function readInstallId(custom: unknown): string | null {
  const id = text(asRecord(custom)?.install_id)
  return id && INSTALL_ID.test(id) ? id : null
}

function text(value: unknown): string | null {
  return typeof value === "string" && value ? value : null
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : null
}

async function hmacHex(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)))
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("")
}

function fixedEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false
  let diff = 0
  for (let index = 0; index < left.length; index += 1) diff |= left.charCodeAt(index) ^ right.charCodeAt(index)
  return diff === 0
}
