import {
  bearerToken,
  entitlementInstall,
  hashEmailCode,
  hashToken,
  isDesktopPlatform,
  newEmailCode,
  registerEmailAccount,
  registerGoogleAccount,
  syncInstallProToUser,
} from "./account.js"
import { sendAlert, sendOpsEmail, type OpsEmail } from "./alert.js"
import { dictateAudio, formatText } from "./ai/pipeline.js"
import { listProfileIds, resolveProfile } from "./ai/profiles.js"
import { sanitizeSceneHint } from "./ai/scenes.js"
import type { ProfileOverrides, ProviderSecrets } from "./ai/types.js"
import { isRewriteMode, rewriteText, sanitizeStyle, sanitizeVocabulary } from "./groq.js"
import { isPaddleWebhookIp } from "./paddle-ip.js"
import { decidePaddleEvent, verifyPaddleSignature, type PaddlePrices } from "./paddle.js"
import {
  billedSeconds,
  gate,
  isPro,
  remainingFreeSeconds,
  utcDay,
  type Install,
  type Limits,
} from "./plan.js"
import type { Store, User } from "./store.js"

const MAX_AUDIO_BYTES = 4_500_000
const MAX_REWRITE_CHARS = 2_500
const FREE_DAILY_REWRITES = 50
const FREE_IP_DAILY_REWRITES = 100
const PRO_DAILY_REWRITES = 200
const INSTALL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type Config = {
  groqApiKey: string
  aiSecrets?: ProviderSecrets
  aiProfile?: ProfileOverrides
  evalApiKey?: string
  ipSalt: string
  limits: Limits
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
  opsAlertEmail?: string
  opsEmail?: OpsEmail
  googleOAuth?: { clientId: string; clientSecret: string }
}

function providerSecrets(config: Config): ProviderSecrets {
  return {
    GROQ_API_KEY: config.groqApiKey,
    ...config.aiSecrets,
  }
}

function resolveRequestProfile(request: Request, config: Config) {
  const evalKey = request.headers.get("X-SayEase-Eval-Key")?.trim()
  const requested =
    evalKey && config.evalApiKey && evalKey === config.evalApiKey
      ? request.headers.get("X-SayEase-Profile")?.trim() || undefined
      : undefined
  return resolveProfile(config.aiProfile, requested)
}

export type Deps = {
  store: Store
  config: Config
  fetch: typeof fetch
  now: () => number
  waitUntil?: (promise: Promise<unknown>) => void
}

function notifyAlert(deps: Deps, key: string, title: string, detail: string): void {
  const event = { key, title, detail, now: deps.now() }
  const jobs: Promise<unknown>[] = []
  if (deps.config.alertWebhookUrl) jobs.push(sendAlert(deps.config.alertWebhookUrl, event, deps.fetch))
  if (deps.config.opsAlertEmail) jobs.push(sendOpsEmail(deps.config.opsEmail, deps.config.opsAlertEmail, event))
  if (!jobs.length) return
  const promise = Promise.all(jobs)
  if (deps.waitUntil) deps.waitUntil(promise)
  else void promise
}

export async function handle(request: Request, deps: Deps): Promise<Response> {
  const url = new URL(request.url)
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS })
  try {
    if (request.method === "POST" && url.pathname === "/v1/checkout") return await checkout(request, deps)
    if (request.method === "POST" && url.pathname === "/v1/waitlist") return await waitlistRoute(request, deps)
    if (request.method === "POST" && url.pathname === "/v1/auth/google/exchange") return await googleExchangeRoute(request, deps)
    if (request.method === "POST" && url.pathname === "/v1/auth/email/start") return await emailStartRoute(request, deps)
    if (request.method === "POST" && url.pathname === "/v1/auth/email/verify") return await emailVerifyRoute(request, deps)
    if (request.method === "POST" && url.pathname === "/v1/auth/sign-out") return await signOutRoute(request, deps)
    if (request.method === "GET" && url.pathname === "/v1/status") return await status(request, deps)
    if (request.method === "GET" && url.pathname === "/v1/profiles") return profilesRoute(request, deps)
    if (request.method === "POST" && url.pathname === "/v1/transcribe") return await transcribeRoute(request, deps)
    if (request.method === "POST" && url.pathname === "/v1/format") return await formatRoute(request, deps)
    if (request.method === "POST" && url.pathname === "/v1/rewrite") return await rewriteRoute(request, deps)
    if (request.method === "POST" && url.pathname === "/v1/webhooks/paddle") return await paddleWebhook(request, deps)
    if (request.method === "GET" && url.pathname === "/checkout") return checkoutPage(request, deps.config)
    if (request.method === "GET" && url.pathname === "/open-app") return openAppPage()
    return json({ error: "not_found" }, 404)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error("Unhandled", message)
    notifyAlert(deps, `unhandled:${url.pathname}`, "Worker unhandled 500", `Route: ${request.method} ${url.pathname}\nError: ${message}`)
    return json({ error: "server_error" }, 500)
  }
}

async function googleExchangeRoute(request: Request, deps: Deps): Promise<Response> {
  const oauth = deps.config.googleOAuth
  if (!oauth) return json({ error: "google_auth_unconfigured" }, 503)
  const body = (await request.json().catch(() => ({}))) as {
    code?: unknown
    code_verifier?: unknown
    redirect_uri?: unknown
    install_id?: unknown
  }
  const code = typeof body.code === "string" ? body.code.trim() : ""
  const verifier = typeof body.code_verifier === "string" ? body.code_verifier.trim() : ""
  const redirectUri = typeof body.redirect_uri === "string" ? body.redirect_uri.trim() : ""
  const installRaw = typeof body.install_id === "string" ? body.install_id.trim() : ""
  if (!code || !verifier || !/^http:\/\/127\.0\.0\.1:\d{2,5}\/auth\/google\/callback$/.test(redirectUri)) {
    return json({ error: "bad_oauth_params" }, 400)
  }
  if (installRaw && !INSTALL_ID.test(installRaw)) return json({ error: "bad_install_id" }, 400)

  const form = new URLSearchParams({
    client_id: oauth.clientId,
    client_secret: oauth.clientSecret,
    code,
    code_verifier: verifier,
    grant_type: "authorization_code",
    redirect_uri: redirectUri,
  })
  const tokenRes = await deps.fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  })
  if (!tokenRes.ok) return json({ error: "token_exchange_failed" }, 502)
  const tokenData = (await tokenRes.json().catch(() => ({}))) as { access_token?: unknown }
  if (typeof tokenData.access_token !== "string" || !tokenData.access_token) {
    return json({ error: "token_exchange_failed" }, 502)
  }

  const userRes = await deps.fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  })
  if (!userRes.ok) return json({ error: "userinfo_failed" }, 502)
  const profile = (await userRes.json().catch(() => ({}))) as { email?: unknown; name?: unknown; sub?: unknown }
  const email = typeof profile.email === "string" ? profile.email.trim().toLowerCase() : ""
  const sub = typeof profile.sub === "string" ? profile.sub.trim() : ""
  const name = typeof profile.name === "string" ? profile.name.trim() : ""
  if (!email || !sub) return json({ error: "userinfo_failed" }, 502)
  if (!installRaw) return json({ email, name, sub })

  const install = await installById(installRaw, deps)
  if (!install) return json({ error: "bad_install_id" }, 400)
  const registered = await registerGoogleAccount(deps.store, { email, name, sub }, install, deps.now())
  return json({ email, name, sub, token: registered.token })
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const EMAIL_CODE_TTL_MS = 90 * 1000
const EMAIL_CODE_RESEND_MS = 90 * 1000
const EMAIL_CODE_MAX_ATTEMPTS = 5

function readEmail(value: unknown): string {
  const email = typeof value === "string" ? value.trim().toLowerCase() : ""
  if (!email || email.length > 320 || !EMAIL_RE.test(email)) return ""
  return email
}

async function emailStartRoute(request: Request, deps: Deps): Promise<Response> {
  const body = (await request.json().catch(() => ({}))) as { email?: unknown; install_id?: unknown }
  const email = readEmail(body.email)
  const installRaw = typeof body.install_id === "string" ? body.install_id.trim() : ""
  if (!email) return json({ error: "bad_email" }, 400)
  if (!INSTALL_ID.test(installRaw)) return json({ error: "bad_install_id" }, 400)
  if (!deps.config.opsEmail) return json({ error: "email_auth_unconfigured" }, 503)

  const existing = await deps.store.getEmailCode(email)
  if (existing && existing.expiresAt > deps.now() && deps.now() - existing.createdAt < EMAIL_CODE_RESEND_MS) {
    return json({ error: "email_code_wait" }, 429)
  }

  const code = newEmailCode()
  await deps.store.putEmailCode(email, await hashEmailCode(email, code, deps.config.ipSalt), deps.now() + EMAIL_CODE_TTL_MS, deps.now())
  try {
    await deps.config.opsEmail.send({
      to: email,
      from: "alerts@sayease.work",
      subject: "Your SayEase sign-in code",
      text: `Your SayEase sign-in code is ${code}.\nIt expires in 90 seconds.\nIf you did not ask for this, you can ignore this email.`,
    })
  } catch (error) {
    await deps.store.deleteEmailCode(email)
    const message = error instanceof Error ? error.message : String(error)
    const code = typeof error === "object" && error && "code" in error ? String((error as { code?: unknown }).code ?? "") : ""
    console.error("Email sign-in send failed", code, message)
    return json({ error: "email_send_failed" }, 502)
  }
  return json({ ok: true })
}

async function emailVerifyRoute(request: Request, deps: Deps): Promise<Response> {
  const body = (await request.json().catch(() => ({}))) as { email?: unknown; code?: unknown; install_id?: unknown }
  const email = readEmail(body.email)
  const code = typeof body.code === "string" ? body.code.trim() : ""
  const installRaw = typeof body.install_id === "string" ? body.install_id.trim() : ""
  if (!email || !/^\d{6}$/.test(code)) return json({ error: "bad_email_code" }, 400)
  if (!INSTALL_ID.test(installRaw)) return json({ error: "bad_install_id" }, 400)

  const stored = await deps.store.getEmailCode(email)
  if (!stored || stored.expiresAt <= deps.now()) return json({ error: "email_code_expired" }, 401)
  if (stored.attempts >= EMAIL_CODE_MAX_ATTEMPTS) return json({ error: "email_code_locked" }, 429)
  const expected = await hashEmailCode(email, code, deps.config.ipSalt)
  if (expected !== stored.codeHash) {
    await deps.store.bumpEmailCodeAttempt(email)
    return json({ error: "email_code_invalid" }, 401)
  }

  const install = await installById(installRaw, deps)
  if (!install) return json({ error: "bad_install_id" }, 400)
  await deps.store.deleteEmailCode(email)
  const registered = await registerEmailAccount(deps.store, email, install, deps.now())
  return json({ email, name: registered.user.name, sub: registered.user.googleSub || registered.user.id, token: registered.token })
}

async function signOutRoute(request: Request, deps: Deps): Promise<Response> {
  const token = bearerToken(request)
  if (!token) return json({ error: "sign_in_required" }, 401)
  await deps.store.deleteSession(await hashToken(token))
  return json({ ok: true })
}

async function waitlistRoute(request: Request, deps: Deps): Promise<Response> {
  const body = (await request.json().catch(() => ({}))) as { email?: unknown; os?: unknown; installId?: unknown }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : ""
  if (!email || email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: "bad_email" }, 400)
  }
  const osRaw = typeof body.os === "string" ? body.os.trim().toLowerCase() : ""
  const os = osRaw === "mac" || osRaw === "windows" || osRaw === "both" ? osRaw : ""
  const installRaw = typeof body.installId === "string" ? body.installId.trim() : ""
  const installId = INSTALL_ID.test(installRaw) ? installRaw : null
  await deps.store.addWaitlist({ email, os, installId, createdAt: deps.now() })
  return json({ ok: true })
}

async function status(request: Request, deps: Deps): Promise<Response> {
  const caller = await loadCaller(request, deps)
  if (!caller.ok) return caller.response
  const described = await describe(caller.install, deps)
  if (!deps.config.paddle) return json(described)
  return json({ ...described, pricingUrl: "pricing.html" })
}

async function checkout(request: Request, deps: Deps): Promise<Response> {
  const paddle = deps.config.paddle
  if (!paddle) return json({ error: "checkout_unconfigured" }, 503)
  const caller = await loadCaller(request, deps)
  if (!caller.ok) return caller.response
  const install = caller.install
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

function profilesRoute(request: Request, deps: Deps): Response {
  const evalKey = request.headers.get("X-SayEase-Eval-Key")?.trim()
  if (!deps.config.evalApiKey || !evalKey || evalKey !== deps.config.evalApiKey) {
    return json({ error: "unauthorized" }, 401)
  }
  const active = resolveProfile(deps.config.aiProfile)
  return json({
    activeProfile: active.id,
    asrModel: active.asr.model,
    llmModel: active.llm.model,
    availableProfiles: listProfileIds(),
  })
}

async function transcribeRoute(request: Request, deps: Deps): Promise<Response> {
  const caller = await loadCaller(request, deps)
  if (!caller.ok) return caller.response
  const install = caller.install
  const audio = await request.arrayBuffer()
  if (audio.byteLength === 0) return json({ error: "empty_audio" }, 400)
  if (audio.byteLength > MAX_AUDIO_BYTES) return json({ error: "audio_too_large" }, 413)

  const now = deps.now()
  const day = utcDay(now)
  const ipKey = `ip:${await hash(request.headers.get("CF-Connecting-IP") ?? "unknown", deps.config.ipSalt)}`
  const [installToday, ipToday] = await Promise.all([deps.store.dailySeconds(caller.usageKey, day), deps.store.dailySeconds(ipKey, day)])
  const verdict = gate(install, deps.config.limits, { installToday, ipToday }, now)
  if (!verdict.ok) return json({ error: verdict.error, status: await describe(install, deps) }, verdict.status)

  const profile = resolveRequestProfile(request, deps.config)
  let result
  try {
    const type = request.headers.get("Content-Type") || "audio/webm"
    const vocabulary = decodeVocabHeader(request.headers.get("X-SayEase-Vocab"))
    const cursorContext = decodeContextHeader(request.headers.get("X-SayEase-Context"))
    const language = request.headers.get("X-SayEase-Language") ?? undefined
    const sceneHint = sanitizeSceneHint(request.headers.get("X-SayEase-Scene"))
    const transcribeOnly = request.headers.get("X-SayEase-Mode")?.trim().toLowerCase() === "asr_only"
    result = await dictateAudio(new Blob([audio], { type }), profile, providerSecrets(deps.config), deps.fetch, {
      vocabulary,
      language,
      sceneHint,
      cursorContext,
      transcribeOnly,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error("Transcription failed", message)
    notifyAlert(deps, `transcribe:${message}`, `Transcription failed (${profile.id})`, `Error: ${message}, Install: ${install.id.slice(0, 8)}`)
    return json({ error: "transcription_failed" }, 502)
  }

  const seconds = billedSeconds(result.duration)
  await recordUsage(deps, caller, seconds, day, !verdict.pro, verdict.pro ? null : ipKey)
  const updated = await reloadCaller(deps, caller)
  return json({ text: result.text, seconds, meta: result.meta, status: await describe(updated, deps) })
}

async function formatRoute(request: Request, deps: Deps): Promise<Response> {
  const caller = await loadCaller(request, deps)
  if (!caller.ok) return caller.response
  const install = caller.install
  const body = (await request.json().catch(() => ({}))) as { text?: unknown; scene?: unknown; vocabulary?: unknown; language?: unknown; context?: unknown }
  const text = typeof body.text === "string" ? body.text.trim() : ""
  if (!text) return json({ error: "empty_text" }, 400)
  if (text.length > MAX_REWRITE_CHARS) return json({ error: "text_too_long" }, 413)
  const sceneHint = sanitizeSceneHint(body.scene ?? request.headers.get("X-SayEase-Scene"))
  const vocabulary = sanitizeVocabulary(
    Array.isArray(body.vocabulary) ? body.vocabulary.filter((item): item is string => typeof item === "string") : undefined,
  )

  const now = deps.now()
  const day = utcDay(now)
  const pro = isPro(install, now)
  const ipHash = await hash(request.headers.get("CF-Connecting-IP") ?? "unknown", deps.config.ipSalt)
  const installKey = caller.user ? `rewrite:user:${caller.user.id}` : `rewrite:install:${install.id}`
  const ipKey = `rewrite:ip:${ipHash}`
  const [installToday, ipToday] = await Promise.all([
    deps.store.dailySeconds(installKey, day),
    deps.store.dailySeconds(ipKey, day),
  ])

  if (pro) {
    if (installToday >= PRO_DAILY_REWRITES) return json({ error: "daily_limit", status: await describe(install, deps) }, 429)
  } else {
    if (remainingFreeSeconds(install, deps.config.limits) <= 0) {
      return json({ error: "quota_exhausted", status: await describe(install, deps) }, 402)
    }
    if (installToday >= FREE_DAILY_REWRITES) return json({ error: "rewrite_limit", status: await describe(install, deps) }, 429)
    if (ipToday >= FREE_IP_DAILY_REWRITES) return json({ error: "ip_limit", status: await describe(install, deps) }, 429)
  }

  const profile = resolveRequestProfile(request, deps.config)
  let formatted
  try {
    formatted = await formatText(text, profile, providerSecrets(deps.config), deps.fetch, {
      vocabulary,
      language: request.headers.get("X-SayEase-Language") ?? (typeof body.language === "string" ? body.language : undefined),
      sceneHint,
      cursorContext: decodeContextHeader(request.headers.get("X-SayEase-Context")) || (typeof body.context === "string" ? body.context : ""),
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error("Format failed", message)
    notifyAlert(deps, `format:${message}`, `Format failed (${profile.id})`, `Error: ${message}, Install: ${install.id.slice(0, 8)}`)
    return json({ error: "format_failed" }, 502)
  }

  await deps.store.addDaily(installKey, 1, day)
  if (!pro) await deps.store.addDaily(ipKey, 1, day)
  return json({ text: formatted.text, scene: formatted.scene, meta: formatted.meta, status: await describe(install, deps) })
}

async function rewriteRoute(request: Request, deps: Deps): Promise<Response> {
  const caller = await loadCaller(request, deps)
  if (!caller.ok) return caller.response
  const install = caller.install
  const body = (await request.json().catch(() => ({}))) as { text?: unknown; mode?: unknown; style?: unknown; vocabulary?: unknown }
  const mode = body.mode
  if (!isRewriteMode(mode)) return json({ error: "bad_mode" }, 400)
  const style = mode === "my_style" ? sanitizeStyle(body.style) : ""
  if (mode === "my_style" && !style) {
    return json({ error: "missing_style", message: "Set your writing style in the SayEase side panel first." }, 400)
  }
  const vocabulary = sanitizeVocabulary(Array.isArray(body.vocabulary) ? body.vocabulary.filter((item): item is string => typeof item === "string") : undefined)
  const text = typeof body.text === "string" ? body.text.trim() : ""
  if (!text) return json({ error: "empty_text" }, 400)
  if (text.length > MAX_REWRITE_CHARS) return json({ error: "text_too_long" }, 413)

  const now = deps.now()
  const day = utcDay(now)
  const pro = isPro(install, now)
  const ipHash = await hash(request.headers.get("CF-Connecting-IP") ?? "unknown", deps.config.ipSalt)
  const installKey = caller.user ? `rewrite:user:${caller.user.id}` : `rewrite:install:${install.id}`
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
    rewritten = await rewriteText(text, mode, deps.config.groqApiKey, deps.fetch, { style, vocabulary })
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
<script>${sandbox}Paddle.Initialize({ token: ${JSON.stringify(config.paddleClientToken)}, eventCallback: function (data) { if (data.name === "checkout.completed") location.assign(location.origin + "/open-app"); }${pwCustomer} });
var ptxn = new URLSearchParams(location.search).get("_ptxn");
if (ptxn) Paddle.Checkout.open({ transactionId: ptxn, settings: { successUrl: location.origin + "/open-app" } });</script>
</body>
</html>`
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } })
}

function openAppPage(): Response {
  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Open SayEase</title></head>
<body>
<script>location.replace("sayease://onboarding")</script>
<p><a href="sayease://onboarding">Open SayEase</a></p>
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
    const fields = {
      subscriptionId: decision.lookupId,
      paddlePriceId: decision.priceId,
      paddleTransactionId: decision.transactionId ?? undefined,
      paddleCustomerId: decision.customerId ?? undefined,
      email: email ?? undefined,
    }
    await deps.store.setPro(install.id, decision.proUntil, fields)
    await syncInstallProToUser(deps.store, install.id, decision.proUntil, fields, false)
    return json({ ok: true })
  }

  const install =
    (decision.installId ? await installById(decision.installId, deps) : null) ??
    (await findByLookup(decision.lookupIds, deps))
  if (!install) return json({ ignored: "no_install" })
  await deps.store.setPro(install.id, deps.now(), {})
  await syncInstallProToUser(deps.store, install.id, deps.now(), {}, true)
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

type Caller =
  | { ok: true; install: Install; user: User | null; usageKey: string }
  | { ok: false; response: Response }

async function loadInstall(request: Request, deps: Deps): Promise<Install | null> {
  const id = request.headers.get("X-Install-Id") ?? ""
  if (!INSTALL_ID.test(id)) return null
  return (await deps.store.getInstall(id)) ?? (await deps.store.createInstall(id, deps.now()))
}

async function loadCaller(request: Request, deps: Deps): Promise<Caller> {
  const token = bearerToken(request)
  if (token) {
    const session = await deps.store.getSession(await hashToken(token), deps.now())
    if (!session) return { ok: false, response: json({ error: "sign_in_required" }, 401) }
    const user = await deps.store.getUser(session.userId)
    if (!user) return { ok: false, response: json({ error: "sign_in_required" }, 401) }
    const installId = request.headers.get("X-Install-Id") ?? ""
    if (!INSTALL_ID.test(installId) || installId !== session.installId) {
      return { ok: false, response: json({ error: "bad_install_id" }, 400) }
    }
    const install = (await deps.store.getInstall(installId)) ?? (await deps.store.createInstall(installId, deps.now()))
    return { ok: true, install: entitlementInstall(install, user), user, usageKey: `user:${user.id}` }
  }
  if (isDesktopPlatform(request)) return { ok: false, response: json({ error: "sign_in_required" }, 401) }
  const install = await loadInstall(request, deps)
  if (!install) return { ok: false, response: json({ error: "bad_install_id" }, 400) }
  return { ok: true, install, user: null, usageKey: `install:${install.id}` }
}

async function recordUsage(
  deps: Deps,
  caller: Extract<Caller, { ok: true }>,
  seconds: number,
  day: string,
  countFree: boolean,
  ipKey: string | null,
): Promise<void> {
  if (caller.user) {
    await deps.store.addUserUsage(caller.user.id, seconds, day, countFree, ipKey)
    const user = await deps.store.getUser(caller.user.id)
    if (user) await deps.store.syncInstallEntitlement(caller.install.id, user)
    return
  }
  await deps.store.addUsage(caller.install.id, seconds, day, countFree, ipKey)
}

async function reloadCaller(deps: Deps, caller: Extract<Caller, { ok: true }>): Promise<Install> {
  if (caller.user) {
    const user = (await deps.store.getUser(caller.user.id)) ?? caller.user
    const install = (await deps.store.getInstall(caller.install.id)) ?? caller.install
    return entitlementInstall(install, user)
  }
  return (await deps.store.getInstall(caller.install.id)) ?? caller.install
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

function decodeHeaderValue(header: string): string {
  const normalized = header.replace(/\+/g, " ")
  try {
    return decodeURIComponent(normalized)
  } catch {
    return normalized
  }
}

function decodeVocabHeader(header: string | null): string[] {
  if (!header) return []
  return sanitizeVocabulary(decodeHeaderValue(header))
}

function decodeContextHeader(header: string | null): string {
  if (!header) return ""
  return decodeHeaderValue(header).replace(/\s+/g, " ").trim().slice(-240)
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, X-Install-Id, X-SayEase-Vocab, X-SayEase-Context, X-SayEase-Mode, X-SayEase-Language, X-SayEase-Scene, X-SayEase-Platform, X-SayEase-Profile, X-SayEase-Eval-Key",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...CORS } })
}
