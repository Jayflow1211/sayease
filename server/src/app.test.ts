import assert from "node:assert/strict"
import { createHmac } from "node:crypto"
import test from "node:test"
import { clearAlertCooldownForTests } from "./alert.js"
import { handle, type Config } from "./app.js"
import { MemoryStore } from "./memory-store.js"

const ID = "11111111-2222-4333-8444-555555555555"
const OTHER = "99999999-2222-4333-8444-555555555555"
const NOW = Date.parse("2026-11-15T12:00:00Z")

const config: Config = {
  groqApiKey: "test-groq",
  webhookSecret: "hook-secret",
  ipSalt: "salt",
  limits: { freeSeconds: 1800, freeIpDailySeconds: 3600, proDailySeconds: 10800 },
  lifetimeVariantId: "333",
  storeId: "11",
  paddleWebhookSecret: "paddle-secret",
  paddlePrices: { monthly: "pri_monthly", yearly: "pri_yearly", lifetime: "pri_lifetime" },
  paddleClientToken: "",
  paddleEnvironment: "",
}

type Call = { url: string; init?: RequestInit }

function setup(groq: { text?: string; duration?: number; status?: number } = {}, license: object = {}, configOverrides: Partial<Config> = {}) {
  const store = new MemoryStore()
  const calls: Call[] = []
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, init })
    if (url.includes("groq.com")) {
      if (groq.status && groq.status !== 200) return new Response("{}", { status: groq.status })
      if (url.includes("/chat/completions")) {
        return Response.json({ choices: [{ message: { content: groq.text ?? "Polished text." } }] })
      }
      return Response.json({ text: ` ${groq.text ?? "Hello there."} `, duration: groq.duration ?? 4.2 })
    }
    if (url.includes("/licenses/")) return Response.json(license)
    if (url.includes("api.paddle.com/ips")) {
      return Response.json({ data: { ipv4_cidrs: ["52.11.166.252/32"] } })
    }
    throw new Error(`unexpected fetch ${url}`)
  }) as typeof fetch
  const deps = { store, config: { ...config, ...configOverrides }, fetch: fakeFetch, now: () => NOW }
  const call = (path: string, init: RequestInit & { id?: string; ip?: string } = {}) => {
    const headers = new Headers(init.headers)
    if (init.id !== undefined) headers.set("X-Install-Id", init.id)
    headers.set("CF-Connecting-IP", init.ip ?? "203.0.113.5")
    return handle(new Request(`https://api.example${path}`, { ...init, headers }), deps)
  }
  const audio = (id = ID, ip?: string) => call("/v1/transcribe", { method: "POST", id, ip, body: new Uint8Array(2000), headers: { "Content-Type": "audio/webm" } })
  const hook = (payload: object, secret = config.webhookSecret) => {
    const body = JSON.stringify(payload)
    const signature = createHmac("sha256", secret).update(body).digest("hex")
    return call("/v1/webhooks/lemonsqueezy", { method: "POST", body, headers: { "X-Signature": signature } })
  }
  const paddle = (
    payload: object,
    secret = deps.config.paddleWebhookSecret,
    timestamp = Math.floor(Date.now() / 1000),
    headers: Record<string, string> = {},
  ) => {
    const body = JSON.stringify(payload)
    const signature = createHmac("sha256", secret).update(`${timestamp}:${body}`).digest("hex")
    return call("/v1/webhooks/paddle", {
      method: "POST",
      body,
      ip: headers["CF-Connecting-IP"],
      headers: { "Paddle-Signature": `ts=${timestamp};h1=${signature}`, ...headers },
    })
  }
  return { store, calls, call, audio, hook, paddle }
}

test("status creates a free install with 30 minutes and checkout links carrying the install id", async () => {
  const { call, store } = setup()
  const response = await call("/v1/status", { id: ID })
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.plan, "free")
  assert.equal(body.remainingSeconds, 1800)
  assert.equal(body.plans.length, 3)
  assert.deepEqual(body.plans.map((plan: { price: string }) => plan.price), ["$8.49", "$82", "$260"])
  assert.deepEqual(body.plans.map((plan: { priceId: string }) => plan.priceId), ["pri_monthly", "pri_yearly", "pri_lifetime"])
  assert.equal(body.purchase, null)
  assert.ok(store.installs.has(ID))
})

test("checkout creates a Paddle transaction for the install", async () => {
  const store = new MemoryStore()
  let sent = ""
  const response = await handle(new Request("https://api.example/v1/checkout", {
    method: "POST",
    headers: { "X-Install-Id": ID, "Content-Type": "application/json" },
    body: JSON.stringify({ plan: "yearly" }),
  }), {
    store,
    config: {
      ...config,
      paddle: {
        environment: "sandbox",
        apiKey: "pdl_test",
        prices: { monthly: "pri_monthly", yearly: "pri_yearly", lifetime: "pri_lifetime" },
      },
    },
    fetch: (async (input: string | URL | Request, init?: RequestInit) => {
      sent = String(init?.body)
      assert.equal(String(input), "https://sandbox-api.paddle.com/transactions")
      return Response.json({ data: { id: "txn_test", checkout: { url: "https://sandbox-checkout.paddle.com/pay?_ptxn=txn_test" } } })
    }) as typeof fetch,
    now: () => NOW,
  })
  assert.equal(response.status, 200)
  assert.equal((await response.json()).url, "https://sandbox-checkout.paddle.com/pay?_ptxn=txn_test")
  assert.match(sent, /pri_yearly/)
  assert.match(sent, new RegExp(ID))
  assert.deepEqual(store.checkouts, [
    { installId: ID, plan: "yearly", transactionId: "txn_test", status: "created", createdAt: NOW },
  ])
})

test("failed checkout logs failure and sends async alert", async () => {
  clearAlertCooldownForTests()
  const store = new MemoryStore()
  const alerts: Array<{ url: string; body: string }> = []
  const pending: Promise<unknown>[] = []
  const response = await handle(new Request("https://api.example/v1/checkout", {
    method: "POST",
    headers: { "X-Install-Id": ID, "Content-Type": "application/json" },
    body: JSON.stringify({ plan: "monthly" }),
  }), {
    store,
    config: {
      ...config,
      alertWebhookUrl: "https://open.feishu.cn/open-apis/bot/v2/hook/test",
      paddle: {
        environment: "production",
        apiKey: "pdl_expired",
        prices: { monthly: "pri_monthly", yearly: "pri_yearly", lifetime: "pri_lifetime" },
      },
    },
    fetch: (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      if (url.includes("feishu.cn")) {
        alerts.push({ url, body: String(init?.body ?? "") })
        return new Response("ok", { status: 200 })
      }
      return new Response("unauthorized", { status: 401 })
    }) as typeof fetch,
    now: () => NOW,
    waitUntil: (promise) => {
      pending.push(promise)
    },
  })
  assert.equal(response.status, 502)
  await Promise.all(pending)
  assert.deepEqual(store.checkouts, [
    { installId: ID, plan: "monthly", transactionId: null, status: "failed", createdAt: NOW },
  ])
  assert.equal(alerts.length, 1)
  assert.match(alerts[0].body, /Paddle checkout failed \(401\)/)
})

test("a malformed install id is rejected", async () => {
  const { call } = setup()
  assert.equal((await call("/v1/status", { id: "nope" })).status, 400)
  assert.equal((await call("/v1/status")).status, 400)
})

test("transcribe returns the text and bills Groq's duration", async () => {
  const { audio, calls } = setup({ text: "Thursday at ten.", duration: 4.2 })
  const response = await audio()
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.text, "Thursday at ten.")
  assert.equal(body.seconds, 5)
  assert.equal(body.status.remainingSeconds, 1795)
  const groq = calls.find((call) => call.url.includes("groq.com"))!
  assert.equal(new Headers(groq.init!.headers).get("Authorization"), "Bearer test-groq")
  assert.equal((groq.init!.body as FormData).get("response_format"), "verbose_json")
})

test("an exhausted free install gets 402 and Groq is not called", async () => {
  const { audio, store, calls } = setup()
  await store.createInstall(ID)
  store.installs.get(ID)!.usedSeconds = 1800
  const response = await audio()
  assert.equal(response.status, 402)
  const body = await response.json()
  assert.equal(body.error, "quota_exhausted")
  assert.equal(body.status.remainingSeconds, 0)
  assert.equal(calls.length, 0)
})

test("the last recording may run past the quota, then the paywall shows", async () => {
  const { audio, store } = setup({ duration: 30 })
  await store.createInstall(ID)
  store.installs.get(ID)!.usedSeconds = 1790
  assert.equal((await audio()).status, 200)
  assert.equal((await audio()).status, 402)
})

test("free installs behind one IP share 60 minutes a day", async () => {
  const { audio } = setup({ duration: 1800 })
  assert.equal((await audio(ID)).status, 200)
  assert.equal((await audio(OTHER)).status, 200)
  const third = await audio("aaaaaaaa-2222-4333-8444-555555555555")
  assert.equal(third.status, 429)
  assert.equal((await third.json()).error, "ip_limit")
  assert.equal((await audio("bbbbbbbb-2222-4333-8444-555555555555", "198.51.100.7")).status, 200)
})

test("pro is not billed against the free quota", async () => {
  const { audio, store } = setup({ duration: 60 })
  await store.createInstall(ID)
  await store.setPro(ID, null, {})
  const body = await (await audio()).json()
  assert.equal(body.status.plan, "pro")
  assert.equal(body.status.lifetime, true)
  assert.equal(store.installs.get(ID)!.usedSeconds, 0)
})

test("Groq failures return 502 and bill nothing", async () => {
  const { audio, store } = setup({ status: 500 })
  assert.equal((await audio()).status, 502)
  assert.equal(store.installs.get(ID)!.usedSeconds, 0)
})

test("empty and oversized audio are rejected", async () => {
  const { call } = setup()
  assert.equal((await call("/v1/transcribe", { method: "POST", id: ID, body: new Uint8Array(0) })).status, 400)
  assert.equal((await call("/v1/transcribe", { method: "POST", id: ID, body: new Uint8Array(1_600_000) })).status, 413)
})

test("webhooks with a bad signature are refused", async () => {
  const { hook, store } = setup()
  const response = await hook({ meta: { event_name: "order_created", custom_data: { install_id: ID } } }, "wrong")
  assert.equal(response.status, 401)
  assert.equal(store.installs.size, 0)
})

test("a paid lifetime order unlocks the install from the checkout", async () => {
  const { hook, call } = setup()
  await hook({
    meta: { event_name: "order_created", custom_data: { install_id: ID } },
    data: { id: "1", attributes: { status: "paid", first_order_item: { variant_id: 333 } } },
  })
  const body = await (await call("/v1/status", { id: ID })).json()
  assert.equal(body.plan, "pro")
  assert.equal(body.lifetime, true)
})

test("a subscription unlocks until renewal plus grace, and expiry locks it again", async () => {
  const { hook, call } = setup()
  await hook({
    meta: { event_name: "subscription_created", custom_data: { install_id: ID } },
    data: { id: "sub-9", attributes: { status: "active", renews_at: "2026-12-15T12:00:00Z" } },
  })
  let body = await (await call("/v1/status", { id: ID })).json()
  assert.equal(body.plan, "pro")
  assert.equal(body.proUntil, "2026-12-18T12:00:00.000Z")

  await hook({ meta: { event_name: "subscription_expired" }, data: { id: "sub-9", attributes: { status: "expired" } } })
  body = await (await call("/v1/status", { id: ID })).json()
  assert.equal(body.plan, "free")
})

test("a license key restores pro on a new install", async () => {
  const { call, calls } = setup({}, {
    activated: true,
    license_key: { status: "active", expires_at: null },
    instance: { id: "inst-7" },
    meta: { store_id: 11, variant_id: 333 },
  })
  const response = await call("/v1/license", { method: "POST", id: OTHER, body: JSON.stringify({ licenseKey: " KEY-1 " }) })
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.plan, "pro")
  assert.equal(body.lifetime, true)
  assert.match(String(calls[0].init!.body), new RegExp(`instance_name=${OTHER}`))
})

test("Paddle webhooks from non-Paddle IPs are refused in production", async () => {
  const { paddle } = setup(
    {},
    {},
    {
      paddleEnvironment: "production",
      paddle: { environment: "production", apiKey: "pdl_live", prices: { monthly: "pri_m", yearly: "pri_y", lifetime: "pri_l" } },
    },
  )
  const response = await paddle(completed("pri_lifetime"), "paddle-secret", Math.floor(Date.now() / 1000), { "CF-Connecting-IP": "203.0.113.1" })
  assert.equal(response.status, 403)
})

test("Paddle notifications with a bad signature are refused", async () => {
  const { paddle, store } = setup()
  const response = await paddle({ event_type: "transaction.completed", data: { id: "txn_1", custom_data: { install_id: ID } } }, "wrong")
  assert.equal(response.status, 401)
  assert.equal(store.installs.size, 0)
})

test("opening checkout and a failed payment do not grant Pro", async () => {
  const { paddle, call } = setup()
  for (const event_type of ["transaction.created", "transaction.updated", "transaction.paid", "transaction.payment_failed"]) {
    const response = await paddle(completed("pri_lifetime", event_type))
    assert.equal(response.status, 200)
    assert.equal((await response.json()).ignored, event_type)
  }
  assert.equal((await (await call("/v1/status", { id: ID })).json()).plan, "free")
})

test("a completed lifetime transaction grants Pro and a renewal failure keeps it", async () => {
  const { paddle, call } = setup()
  const response = await paddle(completed("pri_lifetime"))
  assert.equal(response.status, 200)
  let body = await (await call("/v1/status", { id: ID })).json()
  assert.equal(body.plan, "pro")
  assert.equal(body.lifetime, true)
  assert.equal(body.purchase.plan, "lifetime")
  assert.equal(body.purchase.transactionId, "txn_1")
  assert.equal(body.purchase.subscriptionId, null)

  const kept = await paddle({ event_type: "subscription.past_due", data: { id: "sub_1", custom_data: { install_id: ID } } })
  assert.equal((await kept.json()).ignored, "subscription.past_due")
  body = await (await call("/v1/status", { id: ID })).json()
  assert.equal(body.plan, "pro")
})

test("a completed yearly transaction stores the checkout email and lasts until the billed period", async () => {
  const { paddle, call, store } = setup()
  await paddle(completed("pri_yearly", "transaction.completed", "2027-11-15T12:00:00Z"))
  const body = await (await call("/v1/status", { id: ID })).json()
  assert.equal(body.plan, "pro")
  assert.equal(body.lifetime, false)
  assert.equal(body.proUntil, "2027-11-15T12:00:00.000Z")
  assert.equal(body.email, "buyer@example.com")
  assert.deepEqual(body.purchase, {
    plan: "yearly",
    priceId: "pri_yearly",
    subscriptionId: "sub_1",
    transactionId: "txn_1",
    customerId: "ctm_1",
  })
  assert.equal(store.installs.get(ID)!.email, "buyer@example.com")
})

test("a yearly transaction without a period is not granted", async () => {
  const { paddle, call } = setup()
  const response = await paddle(completed("pri_yearly", "transaction.completed", null))
  assert.equal((await response.json()).ignored, "missing_period")
  assert.equal((await (await call("/v1/status", { id: ID })).json()).plan, "free")
})

test("subscription cancellation and an approved refund revoke Pro", async () => {
  const { paddle, call, store } = setup()
  await paddle(completed("pri_yearly", "transaction.completed", "2027-11-15T12:00:00Z"))
  await paddle({ event_type: "subscription.canceled", data: { id: "sub_1", custom_data: { install_id: ID } } })
  assert.equal((await (await call("/v1/status", { id: ID })).json()).plan, "free")

  await paddle(completed("pri_lifetime"))
  const pending = await paddle({ event_type: "adjustment.updated", data: { action: "refund", status: "pending_approval", transaction_id: "txn_1" } })
  assert.equal((await pending.json()).ignored, "adjustment_not_final")
  assert.equal(store.installs.get(ID)!.plan, "pro")
  await paddle({ event_type: "adjustment.updated", data: { action: "refund", status: "approved", transaction_id: "txn_1" } })
  assert.equal((await (await call("/v1/status", { id: ID })).json()).plan, "free")
})

function completed(priceId: string, eventType = "transaction.completed", endsAt: string | null = "2027-11-15T12:00:00Z") {
  return {
    event_type: eventType,
    data: {
      id: "txn_1",
      customer_id: "ctm_1",
      customer: { email: "buyer@example.com" },
      subscription_id: priceId === "pri_lifetime" ? null : "sub_1",
      custom_data: { install_id: ID },
      billing_period: endsAt ? { ends_at: endsAt } : null,
      items: [{ price: { id: priceId } }],
    },
  }
}

test("a completed transaction loads the customer when the notification has no email", async () => {
  const store = new MemoryStore()
  const payload = {
    event_type: "transaction.completed",
    data: {
      id: "txn_1",
      customer_id: "ctm_1",
      subscription_id: "sub_1",
      custom_data: { install_id: ID },
      billing_period: { ends_at: "2027-11-15T12:00:00Z" },
      items: [{ price: { id: "pri_monthly" } }],
    },
  }
  const body = JSON.stringify(payload)
  const timestamp = Math.floor(Date.now() / 1000)
  const signature = createHmac("sha256", config.paddleWebhookSecret).update(`${timestamp}:${body}`).digest("hex")
  await handle(new Request("https://api.example/v1/webhooks/paddle", {
    method: "POST",
    headers: { "Paddle-Signature": `ts=${timestamp};h1=${signature}` },
    body,
  }), {
    store,
    config: {
      ...config,
      paddle: { environment: "sandbox", apiKey: "pdl_test", prices: config.paddlePrices! },
    },
    fetch: (async (input: string | URL | Request) => {
      assert.equal(String(input), "https://sandbox-api.paddle.com/customers/ctm_1")
      return Response.json({ data: { id: "ctm_1", email: "Buyer@Example.com" } })
    }) as typeof fetch,
    now: () => NOW,
  })
  assert.equal(store.installs.get(ID)!.email, "buyer@example.com")
})

test("checkout page stays closed until a public client token is configured", async () => {
  const { call } = setup()
  const missing = await call("/checkout")
  assert.equal(missing.status, 503)

  const ready = await handle(new Request("https://api.example/checkout?customer_id=ctm_01abc"), {
    store: new MemoryStore(),
    config: { ...config, paddleClientToken: "test_public", paddleEnvironment: "sandbox" },
    fetch: fetch,
    now: () => NOW,
  })
  assert.equal(ready.status, 200)
  const html = await ready.text()
  assert.match(html, /cdn\.paddle\.com\/paddle\/v2\/paddle\.js/)
  assert.match(html, /test_public/)
  assert.match(html, /Paddle\.Environment\.set\('sandbox'\)/)
  assert.match(html, /pwCustomer:\s*\{\s*id:\s*"ctm_01abc"/)
})

test("a license from another store is rejected", async () => {
  const { call } = setup({}, {
    activated: true,
    license_key: { status: "active" },
    instance: { id: "inst-7" },
    meta: { store_id: 99, variant_id: 333 },
  })
  const response = await call("/v1/license", { method: "POST", id: ID, body: JSON.stringify({ licenseKey: "KEY-1" }) })
  assert.equal(response.status, 400)
  assert.equal((await response.json()).error, "license_rejected")
})

test("rewrite supports proofread/email/shorter and reserves my_style placeholder", async () => {
  const { call, store } = setup({ text: "Hi Alex,\n\nLet's meet at 3 PM.\n\nBest,\nJordan" })
  const ok = await call("/v1/rewrite", {
    method: "POST",
    id: ID,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "hi alex lets meet at 3pm jordan", mode: "email" }),
  })
  assert.equal(ok.status, 200)
  const body = await ok.json()
  assert.equal(body.mode, "email")
  assert.match(body.text, /Hi Alex/)
  assert.equal(store.daily.get(`rewrite:install:${ID}|2026-11-15`), 1)
  assert.equal(store.installs.get(ID)!.usedSeconds, 0)

  const reserved = await call("/v1/rewrite", {
    method: "POST",
    id: ID,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "hello world", mode: "my_style" }),
  })
  assert.equal(reserved.status, 501)
  assert.equal((await reserved.json()).error, "style_not_implemented")

  const badMode = await call("/v1/rewrite", {
    method: "POST",
    id: ID,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "hello", mode: "unknown" }),
  })
  assert.equal(badMode.status, 400)

  const tooLong = await call("/v1/rewrite", {
    method: "POST",
    id: ID,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "a".repeat(2600), mode: "shorter" }),
  })
  assert.equal(tooLong.status, 413)

  store.daily.set(`rewrite:install:${ID}|2026-11-15`, 50)
  const limited = await call("/v1/rewrite", {
    method: "POST",
    id: ID,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "hello world", mode: "proofread" }),
  })
  assert.equal(limited.status, 429)
  assert.equal((await limited.json()).error, "rewrite_limit")
})
