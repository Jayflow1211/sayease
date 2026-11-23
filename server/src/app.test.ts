import assert from "node:assert/strict"
import { createHmac } from "node:crypto"
import test from "node:test"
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
  checkout: {
    monthly: "https://shop.example/buy/monthly",
    yearly: "https://shop.example/buy/yearly",
    lifetime: "https://shop.example/buy/lifetime",
  },
  lifetimeVariantId: "333",
  storeId: "11",
}

type Call = { url: string; init?: RequestInit }

function setup(groq: { text?: string; duration?: number; status?: number } = {}, license: object = {}) {
  const store = new MemoryStore()
  const calls: Call[] = []
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, init })
    if (url.includes("groq.com")) {
      if (groq.status && groq.status !== 200) return new Response("{}", { status: groq.status })
      return Response.json({ text: ` ${groq.text ?? "Hello there."} `, duration: groq.duration ?? 4.2 })
    }
    if (url.includes("/licenses/")) return Response.json(license)
    throw new Error(`unexpected fetch ${url}`)
  }) as typeof fetch
  const deps = { store, config, fetch: fakeFetch, now: () => NOW }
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
  return { store, calls, call, audio, hook }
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
  assert.equal(new URL(body.plans[0].url).searchParams.get("checkout[custom][install_id]"), ID)
  assert.ok(store.installs.has(ID))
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
