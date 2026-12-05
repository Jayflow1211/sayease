import assert from "node:assert/strict"
import test from "node:test"
import { addVocabularyTerm, ApiError, fetchStatus, isExhausted, minutesLeft, removeVocabularyTerm, rewriteText, shouldShowReviewPrompt, transcribeAudio, type Status } from "./api.js"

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

test("shouldShowReviewPrompt triggers after 5 dictations or 3 polishes unless dismissed", () => {
  assert.equal(shouldShowReviewPrompt(undefined), false)
  assert.equal(shouldShowReviewPrompt({ dictations: 4, polishes: 2, dismissed: false }), false)
  assert.equal(shouldShowReviewPrompt({ dictations: 5, polishes: 0, dismissed: false }), true)
  assert.equal(shouldShowReviewPrompt({ dictations: 0, polishes: 3, dismissed: false }), true)
  assert.equal(shouldShowReviewPrompt({ dictations: 10, polishes: 5, dismissed: true }), false)
})

test("transcribeAudio and rewriteText forward personal vocabulary and custom style", async () => {
  let transcribeHeader = ""
  const fakeTranscribe = (async (_url: string, init: RequestInit) => {
    transcribeHeader = new Headers(init.headers).get("X-SayEase-Vocab") ?? ""
    return Response.json({ text: "SayEase", seconds: 2, status })
  }) as typeof fetch
  await transcribeAudio(BASE, ID, new Blob(["abc"]), fakeTranscribe, ["SayEase", "飞书"])
  assert.equal(decodeURIComponent(transcribeHeader), "SayEase, 飞书")

  let rewriteBody = ""
  const fakeRewrite = (async (_url: string, init: RequestInit) => {
    rewriteBody = String(init.body)
    return Response.json({ text: "Shipped SayEase!", status })
  }) as typeof fetch
  await rewriteText(BASE, ID, "shipped sayease", "my_style", fakeRewrite, {
    style: "Short and upbeat",
    vocabulary: ["SayEase"],
  })
  assert.match(rewriteBody, /"style":"Short and upbeat"/)
  assert.match(rewriteBody, /"vocabulary":\["SayEase"\]/)

  const added = addVocabularyTerm(["SayEase"], "Paddle, sayease")
  assert.deepEqual(added.next, ["Paddle", "SayEase"])
  assert.equal(added.added, true)

  const removed = removeVocabularyTerm(added.next, "sayease")
  assert.deepEqual(removed.next, ["Paddle"])
  assert.equal(removed.removed, true)
})
