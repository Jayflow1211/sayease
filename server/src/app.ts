import { sendAlert } from "./alert.js"
import { isRewriteMode, rewriteText, transcribe } from "./groq.js"
import { activateLicense, validateLicense, verifySignature } from "./lemon.js"
import { isPaddleWebhookIp } from "./paddle-ip.js"
import { decidePaddleEvent, verifyPaddleSignature, type PaddlePrices } from "./paddle.js"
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
const MAX_REWRITE_CHARS = 2_500
const FREE_DAILY_REWRITES = 50
const FREE_IP_DAILY_REWRITES = 100
const PRO_DAILY_REWRITES = 200
const INSTALL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type Config = {
  groqApiKey: string
  webhookSecret: string
  ipSalt: string
  limits: Limits
  lifetimeVariantId: string
  storeId: string
  paddle?: {
    environment: "sandbox" | "production"
    apiKey: string
    prices: PaddlePrices
  }
  paddleWebhookSecret: string
  paddlePrices: PaddlePrices | null
  paddleClientToken: string
  paddleEnvironment: "sandbox" | "production" | ""
  alertWebhookUrl?: string
}

export type Deps = {
  store: Store
  config: Config
  fetch: typeof fetch
  now: () => number
  waitUntil?: (promise: Promise<unknown>) => void
}

function notifyAlert(deps: Deps, key: string, title: string, detail: string): void {
  if (!deps.config.alertWebhookUrl) return
  const promise = sendAlert(deps.config.alertWebhookUrl, { key, title, detail, now: deps.now() }, deps.fetch)
  if (deps.waitUntil) deps.waitUntil(promise)
  else void promise
}

export async function handle(request: Request, deps: Deps): Promise<Response> {
  const url = new URL(request.url)
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS })
  try {
    if (request.method === "POST" && url.pathname === "/v1/checkout") return await checkout(request, deps)
    if (request.method === "GET" && url.pathname === "/v1/status") return await status(request, deps)
    if (request.method === "POST" && url.pathname === "/v1/transcribe") return await transcribeRoute(request, deps)
    if (request.method === "POST" && url.pathname === "/v1/rewrite") return await rewriteRoute(request, deps)
    if (request.method === "POST" && url.pathname === "/v1/license") return await license(request, deps)
    if (request.method === "POST" && url.pathname === "/v1/webhooks/lemonsqueezy") return await webhook(request, deps)
    if (request.method === "POST" && url.pathname === "/v1/webhooks/paddle") return await paddleWebhook(request, deps)
    if (request.method === "GET" && url.pathname === "/checkout") return checkoutPage(request, deps.config)
    return json({ error: "not_found" }, 404)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error("Unhandled", message)
    notifyAlert(deps, `unhandled:${url.pathname}`, "Worker unhandled 500", `Route: ${request.method} ${url.pathname}\nError: ${message}`)
    return json({ error: "server_error" }, 500)
  }
}

async function status(request: Request, deps: Deps): Promise<Response> {
  const install = await loadInstall(request, deps)
  if (!install) return json({ error: "bad_install_id" }, 400)
  const described = await describe(await refreshLicense(install, deps), deps)
  if (!deps.config.paddle) return json(described)
  return json({ ...described, pricingUrl: "pricing.html" })
}

async function checkout(request: Request, deps: Deps): Promise<Response> {
  const paddle = deps.config.paddle
  if (!paddle) return json({ error: "checkout_unconfigured" }, 503)
  const install = await loadInstall(request, deps)
  if (!install) return json({ error: "bad_install_id" }, 400)
  const body = (await request.json().catch(() => ({}))) as { plan?: unknown }
  const plan = body.plan === "monthly" || body.plan === "yearly" || body.plan === "lifetime" ? body.plan : ""
  if (!plan) return json({ error: "bad_plan" }, 400)
  const transactionBody: Record<string, unknown> = {
    items: [{ price_id: paddle.prices[plan], quantity: 1 }],
    custom_data: { install_id: install.id },
    collection_mode: "automatic",
  }
  const customerId = install.paddleCustomerId
  if (customerId?.startsWith("ctm_")) transactionBody.customer_id = customerId
  const response = await deps.fetch(`${paddle.environment === "sandbox" ? "https://sandbox-api.paddle.com" : "https://api.paddle.com"}/transactions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${paddle.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(transactionBody),
  })
  const payload = (await response.json().catch(() => ({}))) as { data?: { id?: unknown; checkout?: { url?: unknown } } }
  const url = payload.data?.checkout?.url
  const transactionId = typeof payload.data?.id === "string" ? payload.data.id : null
  if (!response.ok || typeof url !== "string") {
    await recordCheckoutBestEffort(deps.store, {
      installId: install.id,
      plan,
      transactionId,
      status: "failed",
      createdAt: deps.now(),
    })
    notifyAlert(
      deps,
      `checkout:${response.status}`,
      `Paddle checkout failed (${response.status})`,
      `Plan: ${plan}, Env: ${paddle.environment}, Install: ${install.id.slice(0, 8)}`,
    )
    return json({ error: "checkout_failed" }, 502)
  }
  await recordCheckoutBestEffort(deps.store, {
    installId: install.id,
    plan,
    transactionId,
    status: "created",
    createdAt: deps.now(),
  })
  return json({ url })
}

async function recordCheckoutBestEffort(store: Store, event: Parameters<Store["recordCheckout"]>[0]): Promise<void> {
  try {
    await store.recordCheckout(event)
  } catch (error) {
    console.error("Checkout event log failed", error instanceof Error ? error.message : String(error))
  }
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
    const message = error instanceof Error ? error.message : String(error)
    console.error("Transcription failed", message)
    notifyAlert(deps, `transcribe:${message}`, "Groq transcription failed (502)", `Error: ${message}, Install: ${install.id.slice(0, 8)}`)
    return json({ error: "transcription_failed" }, 502)
  }

  const seconds = billedSeconds(transcript.duration)
  await deps.store.addUsage(install.id, seconds, day, !verdict.pro, verdict.pro ? null : ipKey)
  const updated = (await deps.store.getInstall(install.id)) ?? install
  return json({ text: transcript.text, seconds, status: await describe(updated, deps) })
}

async function rewriteRoute(request: Request, deps: Deps): Promise<Response> {
  const install = await loadInstall(request, deps)
  if (!install) return json({ error: "bad_install_id" }, 400)
  const body = (await request.json().catch(() => ({}))) as { text?: unknown; mode?: unknown }
  const mode = body.mode
  if (!isRewriteMode(mode)) return json({ error: "bad_mode" }, 400)
  if (mode === "my_style") {
    return json({ error: "style_not_implemented", message: "My Style is coming soon." }, 501)
  }
  const text = typeof body.text === "string" ? body.text.trim() : ""
  if (!text) return json({ error: "empty_text" }, 400)
  if (text.length > MAX_REWRITE_CHARS) return json({ error: "text_too_long" }, 413)

  const now = deps.now()
  const day = utcDay(now)
  const pro = isPro(install, now)
  const ipHash = await hash(request.headers.get("CF-Connecting-IP") ?? "unknown", deps.config.ipSalt)
  const installKey = `rewrite:install:${install.id}`
  const ipKey = `rewrite:ip:${ipHash}`
  const [installToday, ipToday] = await Promise.all([
    deps.store.dailySeconds(installKey, day),
    deps.store.dailySeconds(ipKey, day),
  ])

  if (pro) {
    if (installToday >= PRO_DAILY_REWRITES) {
      return json({ error: "daily_limit", status: await describe(install, deps) }, 429)
    }
  } else {
    if (remainingFreeSeconds(install, deps.config.limits) <= 0) {
      return json({ error: "quota_exhausted", status: await describe(install, deps) }, 402)
    }
    if (installToday >= FREE_DAILY_REWRITES) {
      return json({ error: "rewrite_limit", status: await describe(install, deps) }, 429)
    }
    if (ipToday >= FREE_IP_DAILY_REWRITES) {
      return json({ error: "ip_limit", status: await describe(install, deps) }, 429)
    }
  }

  let rewritten: string
  try {
    rewritten = await rewriteText(text, mode, deps.config.groqApiKey, deps.fetch)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error("Rewrite failed", message)
    notifyAlert(deps, `rewrite:${message}`, "Groq rewrite failed (502)", `Mode: ${mode}, Error: ${message}, Install: ${install.id.slice(0, 8)}`)
    return json({ error: "rewrite_failed" }, 502)
  }

  await deps.store.addDaily(installKey, 1, day)
  if (!pro) await deps.store.addDaily(ipKey, 1, day)
  return json({ text: rewritten, mode, status: await describe(install, deps) })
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

function checkoutPage(request: Request, config: Config): Response {
  if (!config.paddleClientToken || !config.paddleEnvironment) {
    return new Response("Checkout is not configured.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } })
  }
  const sandbox = config.paddleEnvironment === "sandbox" ? "Paddle.Environment.set('sandbox');" : ""
  const customerParam = new URL(request.url).searchParams.get("customer_id") ?? ""
  const pwCustomer = customerParam.startsWith("ctm_") ? `, pwCustomer: { id: ${JSON.stringify(customerParam)} }` : ""
  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>SayEase checkout</title></head>
<body>
<p>Opening secure checkout…</p>
<script src="https://cdn.paddle.com/paddle/v2/paddle.js"></script>
<script>${sandbox}Paddle.Initialize({ token: ${JSON.stringify(config.paddleClientToken)}${pwCustomer} });</script>
</body>
</html>`
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } })
}

async function paddleWebhook(request: Request, deps: Deps): Promise<Response> {
  if (deps.config.paddleEnvironment === "production") {
    try {
      const allowed = await isPaddleWebhookIp(request.headers.get("CF-Connecting-IP"), deps.fetch, deps.now())
      if (!allowed) return json({ error: "forbidden_ip" }, 403)
    } catch {
      return json({ error: "paddle_ips_unavailable" }, 503)
    }
  }
  const raw = await request.text()
  if (!(await verifyPaddleSignature(raw, request.headers.get("Paddle-Signature"), deps.config.paddleWebhookSecret))) {
    return json({ error: "bad_signature" }, 401)
  }
  const payload = JSON.parse(raw) as unknown
  const prices = deps.config.paddlePrices
  if (!prices) return json({ ignored: "prices_unconfigured" })
  const decision = decidePaddleEvent(payload, prices)
  if (decision.action === "ignore") return json({ ignored: decision.reason })

  if (decision.action === "grant") {
    const install = await installById(decision.installId, deps)
    if (!install) return json({ ignored: "no_install" })
    const email = decision.email ?? (await customerEmailFromPaddle(decision.customerId, deps))
    await deps.store.setPro(install.id, decision.proUntil, {
      subscriptionId: decision.lookupId,
      paddlePriceId: decision.priceId,
      paddleTransactionId: decision.transactionId ?? undefined,
      paddleCustomerId: decision.customerId ?? undefined,
      email: email ?? undefined,
    })
    return json({ ok: true })
  }

  const install =
    (decision.installId ? await installById(decision.installId, deps) : null) ??
    (await findByLookup(decision.lookupIds, deps))
  if (!install) return json({ ignored: "no_install" })
  await deps.store.setPro(install.id, deps.now(), {})
  return json({ ok: true })
}

async function customerEmailFromPaddle(customerId: string | null, deps: Deps): Promise<string | null> {
  const paddle = deps.config.paddle
  if (!customerId || !paddle) return null
  const base = paddle.environment === "sandbox" ? "https://sandbox-api.paddle.com" : "https://api.paddle.com"
  const response = await deps.fetch(`${base}/customers/${customerId}`, { headers: { Authorization: `Bearer ${paddle.apiKey}` } })
  if (!response.ok) return null
  const payload = (await response.json().catch(() => ({}))) as { data?: { email?: unknown } }
  const email = typeof payload.data?.email === "string" ? payload.data.email.trim().toLowerCase() : ""
  if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null
  return email
}

async function installById(id: string, deps: Deps): Promise<Install | null> {
  if (!INSTALL_ID.test(id)) return null
  return (await deps.store.getInstall(id)) ?? (await deps.store.createInstall(id, deps.now()))
}

async function findByLookup(ids: string[], deps: Deps): Promise<Install | null> {
  for (const id of ids) {
    const install = await deps.store.findBySubscription(id)
    if (install) return install
  }
  return null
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
  const { limits, paddlePrices } = deps.config
  const now = deps.now()
  const pro = isPro(install, now)
  const priceId = (id: "monthly" | "yearly" | "lifetime") => paddlePrices?.[id] ?? null
  return {
    plan: pro ? "pro" : "free",
    lifetime: pro && install.proUntil === null,
    proUntil: pro && install.proUntil !== null ? new Date(install.proUntil).toISOString() : null,
    freeSeconds: limits.freeSeconds,
    usedSeconds: Math.min(install.usedSeconds, limits.freeSeconds),
    remainingSeconds: remainingFreeSeconds(install, limits),
    plans: [
      { id: "monthly", label: "Monthly", price: "$8.49", period: "/month", priceId: priceId("monthly") },
      { id: "yearly", label: "Yearly", price: "$82", period: "/year", priceId: priceId("yearly") },
      { id: "lifetime", label: "Lifetime", price: "$260", period: "once", priceId: priceId("lifetime") },
    ],
    purchase: purchaseOf(install, paddlePrices),
    ...(install.email ? { email: install.email } : {}),
  }
}

function purchaseOf(install: Install, prices: PaddlePrices | null) {
  const stored = install.subscriptionId
  const subscriptionId = stored?.startsWith("sub_") ? stored : null
  const transactionId = install.paddleTransactionId ?? (stored?.startsWith("txn_") ? stored : null)
  const priceId = install.paddlePriceId
  const customerId = install.paddleCustomerId
  if (!subscriptionId && !transactionId && !priceId && !customerId) return null
  return { plan: namedPlan(priceId, prices), priceId, subscriptionId, transactionId, customerId }
}

function namedPlan(priceId: string | null, prices: PaddlePrices | null): "monthly" | "yearly" | "lifetime" | null {
  if (!priceId || !prices) return null
  if (priceId === prices.monthly) return "monthly"
  if (priceId === prices.yearly) return "yearly"
  if (priceId === prices.lifetime) return "lifetime"
  return null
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
