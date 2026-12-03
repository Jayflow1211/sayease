import assert from "node:assert/strict"
import test from "node:test"
import { ApiError, activateLicense, fetchStatus, isExhausted, minutesLeft, rewriteText, transcribeAudio, type Status } from "./api.js"

const BASE = "https://api.example"
const ID = "11111111-2222-4333-8444-555555555555"
const status: Status = {
  plan: "free",
  lifetime: false,
  proUntil: null,
  freeSeconds: 1800,
  usedSeconds: 65,
  remainingSeconds: 1735,
  plans: [{ id: "monthly", label: "Monthly", price: "$8.49", period: "/month", url: "https://shop.example/m" }],
}

test("status sends the install id", async () => {
  let headers = new Headers()
  const fake = (async (url: string, init: RequestInit) => {
    assert.equal(url, `${BASE}/v1/status`)
    headers = new Headers(init.headers)
    return Response.json(status)
  }) as typeof fetch
  assert.deepEqual(await fetchStatus(BASE, ID, fake), status)
  assert.equal(headers.get("X-Install-Id"), ID)
})

test("transcribe posts the raw audio and returns text with the new status", async () => {
  let body: unknown
  const fake = (async (_url: string, init: RequestInit) => {
    body = init.body
    return Response.json({ text: " Hello. ", seconds: 3, status })
  }) as typeof fetch
  const audio = new Blob(["abc"], { type: "audio/webm" })
  const result = await transcribeAudio(BASE, ID, audio, fake)
  assert.equal(result.text, "Hello.")
  assert.equal(result.seconds, 3)
  assert.equal(body, audio)
})

test("an exhausted quota becomes an ApiError with the paywall status", async () => {
  const empty = { ...status, usedSeconds: 1800, remainingSeconds: 0 }
  const fake = (async () => Response.json({ error: "quota_exhausted", status: empty }, { status: 402 })) as typeof fetch
  await assert.rejects(transcribeAudio(BASE, ID, new Blob(["abc"]), fake), (error: unknown) => {
    assert.ok(error instanceof ApiError)
    assert.equal(error.code, "quota_exhausted")
    assert.match(error.message, /free minutes are used up/)
    assert.equal(error.status?.remainingSeconds, 0)
    return true
  })
})

test("an empty recording is not sent", async () => {
  const fake = (async () => {
    throw new Error("should not be called")
  }) as typeof fetch
  await assert.rejects(transcribeAudio(BASE, ID, new Blob(), fake), /No audio captured/)
})

test("a network failure reads as offline", async () => {
  const fake = (async () => {
    throw new TypeError("Failed to fetch")
  }) as typeof fetch
  await assert.rejects(fetchStatus(BASE, ID, fake), (error: unknown) => error instanceof ApiError && error.code === "offline")
})

test("a rejected license shows the server's message", async () => {
  const fake = (async () => Response.json({ error: "license_rejected", message: "This license key has reached the activation limit." }, { status: 400 })) as typeof fetch
  await assert.rejects(activateLicense(BASE, ID, "KEY", fake), /activation limit/)
})

test("exhausted only applies to the free plan", () => {
  assert.equal(isExhausted({ ...status, remainingSeconds: 0 }), true)
  assert.equal(isExhausted({ ...status, plan: "pro", remainingSeconds: 0 }), false)
  assert.equal(isExhausted(status), false)
  assert.equal(isExhausted(null), false)
  assert.equal(minutesLeft(status), 28)
})

test("rewriteText posts selected text and mode and returns rewritten text", async () => {
  let payload = ""
  const fake = (async (url: string, init: RequestInit) => {
    assert.equal(url, `${BASE}/v1/rewrite`)
    payload = String(init.body)
    return Response.json({ text: " Cleaned up. ", status })
  }) as typeof fetch
  const result = await rewriteText(BASE, ID, "  um cleaned up ", "proofread", fake)
  assert.equal(result.text, "Cleaned up.")
  assert.match(payload, /"mode":"proofread"/)
  assert.match(payload, /"text":"um cleaned up"/)
})
