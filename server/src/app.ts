import { transcribe } from "./groq.js"
import { activateLicense, validateLicense, verifySignature } from "./lemon.js"
import {
  LICENSE_RECHECK_MS,
  billedSeconds,
  gate,
  isPro,
  remainingFreeSeconds,
  subscriptionUntil,
  utcDay,
  type Install,
  type Limits,
} from "./plan.js"
import type { Store } from "./store.js"

const MAX_AUDIO_BYTES = 1_500_000
const INSTALL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type Config = {
  groqApiKey: string
  webhookSecret: string
  ipSalt: string
  limits: Limits
  checkout: { monthly: string; yearly: string; lifetime: string }
  lifetimeVariantId: string
  storeId: string
}

export type Deps = { store: Store; config: Config; fetch: typeof fetch; now: () => number }

export async function handle(request: Request, deps: Deps): Promise<Response> {
  const url = new URL(request.url)
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS })
  try {
    if (request.method === "GET" && url.pathname === "/v1/status") return await status(request, deps)
    if (request.method === "POST" && url.pathname === "/v1/transcribe") return await transcribeRoute(request, deps)
    if (request.method === "POST" && url.pathname === "/v1/license") return await license(request, deps)
    if (request.method === "POST" && url.pathname === "/v1/webhooks/lemonsqueezy") return await webhook(request, deps)
    return json({ error: "not_found" }, 404)
  } catch (error) {
    console.error("Unhandled", error instanceof Error ? error.message : String(error))
    return json({ error: "server_error" }, 500)
  }
}

async function status(request: Request, deps: Deps): Promise<Response> {
  const install = await loadInstall(request, deps)
  if (!install) return json({ error: "bad_install_id" }, 400)
  return json(await describe(await refreshLicense(install, deps), deps))
}

async function transcribeRoute(request: Request, deps: Deps): Promise<Response> {
  const install = await loadInstall(request, deps)
  if (!install) return json({ error: "bad_install_id" }, 400)
  const audio = await request.arrayBuffer()
  if (audio.byteLength === 0) return json({ error: "empty_audio" }, 400)
  if (audio.byteLength > MAX_AUDIO_BYTES) return json({ error: "audio_too_large" }, 413)

  const now = deps.now()
  const day = utcDay(now)
  const ipKey = `ip:${await hash(request.headers.get("CF-Connecting-IP") ?? "unknown", deps.config.ipSalt)}`
  const [installToday, ipToday] = await Promise.all([deps.store.dailySeconds(`install:${install.id}`, day), deps.store.dailySeconds(ipKey, day)])
  const verdict = gate(install, deps.config.limits, { installToday, ipToday }, now)
  if (!verdict.ok) return json({ error: verdict.error, status: await describe(install, deps) }, verdict.status)

  let transcript
  try {
    const type = request.headers.get("Content-Type") || "audio/webm"
    transcript = await transcribe(new Blob([audio], { type }), deps.config.groqApiKey, deps.fetch)
  } catch (error) {
    console.error("Transcription failed", error instanceof Error ? error.message : String(error))
    return json({ error: "transcription_failed" }, 502)
  }

  const seconds = billedSeconds(transcript.duration)
  await deps.store.addUsage(install.id, seconds, day, !verdict.pro, verdict.pro ? null : ipKey)
  const updated = (await deps.store.getInstall(install.id)) ?? install
  return json({ text: transcript.text, seconds, status: await describe(updated, deps) })
}

async function license(request: Request, deps: Deps): Promise<Response> {
  const install = await loadInstall(request, deps)
  if (!install) return json({ error: "bad_install_id" }, 400)
  const body = (await request.json().catch(() => ({}))) as { licenseKey?: unknown }
  const licenseKey = typeof body.licenseKey === "string" ? body.licenseKey.trim() : ""
  if (!licenseKey) return json({ error: "missing_license_key", message: "Paste the license key from your receipt email." }, 400)

  const result =
    install.licenseKey === licenseKey && install.licenseInstance
      ? await validateLicense(licenseKey, install.licenseInstance, deps.fetch)
      : await activateLicense(licenseKey, install.id, deps.fetch)
  if (!result.ok || (deps.config.storeId && result.storeId !== deps.config.storeId)) {
    return json({ error: "license_rejected", message: result.error || "This license key is not for SayEase." }, 400)
  }
  const lifetime = result.variantId === deps.config.lifetimeVariantId
  const proUntil = lifetime ? null : (result.expiresAt ?? deps.now() + LICENSE_RECHECK_MS)
  await deps.store.setPro(install.id, proUntil, { licenseKey, licenseInstance: result.instanceId })
  const updated = (await deps.store.getInstall(install.id)) ?? install
  return json(await describe(updated, deps))
}

type WebhookPayload = {
  meta?: { event_name?: string; custom_data?: { install_id?: unknown } }
  data?: {
    id?: string
    attributes?: {
      status?: string
      renews_at?: string | null
      ends_at?: string | null
      first_order_item?: { variant_id?: number | string }
    }
  }
}

async function webhook(request: Request, deps: Deps): Promise<Response> {
  const raw = await request.text()
  if (!(await verifySignature(raw, request.headers.get("X-Signature"), deps.config.webhookSecret))) {
    return json({ error: "bad_signature" }, 401)
  }
  const payload = JSON.parse(raw) as WebhookPayload
  const event = payload.meta?.event_name ?? ""
  const attributes = payload.data?.attributes ?? {}
  const customId = payload.meta?.custom_data?.install_id
  const subscriptionId = event.startsWith("subscription_") ? payload.data?.id : undefined

  let install: Install | null = null
  if (typeof customId === "string" && INSTALL_ID.test(customId)) {
    install = (await deps.store.getInstall(customId)) ?? (await deps.store.createInstall(customId, deps.now()))
  } else if (subscriptionId) {
    install = await deps.store.findBySubscription(subscriptionId)
  }
  if (!install) return json({ ignored: "no_install" })

  if (event === "order_created" || event === "order_refunded") {
    if (String(attributes.first_order_item?.variant_id) !== deps.config.lifetimeVariantId) return json({ ignored: "not_lifetime" })
    const refunded = event === "order_refunded" || attributes.status === "refunded"
    if (attributes.status !== "paid" && !refunded) return json({ ignored: "not_paid" })
    await deps.store.setPro(install.id, refunded ? deps.now() : null, {})
    return json({ ok: true })
  }
  if (subscriptionId) {
    if (install.plan === "pro" && install.proUntil === null) return json({ ignored: "already_lifetime" })
    await deps.store.setPro(install.id, subscriptionUntil(attributes, deps.now()), { subscriptionId })
    return json({ ok: true })
  }
  return json({ ignored: event })
}

async function loadInstall(request: Request, deps: Deps): Promise<Install | null> {
  const id = request.headers.get("X-Install-Id") ?? ""
  if (!INSTALL_ID.test(id)) return null
  return (await deps.store.getInstall(id)) ?? (await deps.store.createInstall(id, deps.now()))
}

async function refreshLicense(install: Install, deps: Deps): Promise<Install> {
  const now = deps.now()
  const due = install.plan === "pro" && install.proUntil !== null && install.proUntil - now < 7 * 86_400_000
  if (!due || !install.licenseKey || !install.licenseInstance || install.subscriptionId) return install
  try {
    const result = await validateLicense(install.licenseKey, install.licenseInstance, deps.fetch)
    const proUntil = result.ok ? (result.expiresAt ?? now + LICENSE_RECHECK_MS) : Math.min(install.proUntil ?? now, now)
    await deps.store.setPro(install.id, proUntil, {})
    return { ...install, proUntil }
  } catch {
    return install
  }
}

async function describe(install: Install, deps: Deps) {
  const { limits, checkout } = deps.config
  const now = deps.now()
  const pro = isPro(install, now)
  const link = (base: string) => {
    const url = new URL(base)
    url.searchParams.set("checkout[custom][install_id]", install.id)
    return url.toString()
  }
  return {
    plan: pro ? "pro" : "free",
    lifetime: pro && install.proUntil === null,
    proUntil: pro && install.proUntil !== null ? new Date(install.proUntil).toISOString() : null,
    freeSeconds: limits.freeSeconds,
    usedSeconds: Math.min(install.usedSeconds, limits.freeSeconds),
    remainingSeconds: remainingFreeSeconds(install, limits),
    plans: [
      { id: "monthly", label: "Monthly", price: "$8.49", period: "/month", url: link(checkout.monthly) },
      { id: "yearly", label: "Yearly", price: "$82", period: "/year", url: link(checkout.yearly) },
      { id: "lifetime", label: "Lifetime", price: "$260", period: "once", url: link(checkout.lifetime) },
    ],
  }
}

async function hash(value: string, salt: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}:${value}`)))
  return [...digest.slice(0, 12)].map((byte) => byte.toString(16).padStart(2, "0")).join("")
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, X-Install-Id",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...CORS } })
}
