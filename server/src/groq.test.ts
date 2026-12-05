import assert from "node:assert/strict"
import test from "node:test"
import { rewriteText, transcribe } from "./groq.js"

const audio = new Blob([new Uint8Array(32)], { type: "audio/webm" })

test("polish calls the free-tier gpt-oss model and drops reasoning text", async () => {
  let polish: { model?: string; reasoning_effort?: string } = {}
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    if (url.includes("/audio/transcriptions")) return Response.json({ text: "um hello there", duration: 1.2 })
    polish = JSON.parse(String(init?.body)) as typeof polish
    return Response.json({
      choices: [{ message: { content: "<think>cleanup</think>\nHello there." } }],
    })
  }) as typeof fetch

  const result = await transcribe(audio, "test-key", fetchImpl)
  assert.equal(polish.model, "openai/gpt-oss-20b")
  assert.equal(polish.reasoning_effort, "low")
  assert.equal(result.text, "Hello there.")
  assert.equal(result.duration, 1.2)
})

test("a whisper 429 is retried once", async () => {
  let attempts = 0
  const fetchImpl = (async (input: string | URL | Request) => {
    if (!String(input).includes("/audio/transcriptions")) return new Response("unused", { status: 500 })
    attempts += 1
    if (attempts === 1) return new Response("busy", { status: 429, headers: { "retry-after": "0" } })
    return Response.json({ text: "Hi.", duration: 1 })
  }) as typeof fetch

  const result = await transcribe(audio, "test-key", fetchImpl)
  assert.equal(attempts, 2)
  assert.equal(result.text, "Hi.")
})

test("polish failure keeps the whisper text", async () => {
  const fetchImpl = (async (input: string | URL | Request) => {
    if (String(input).includes("/audio/transcriptions")) return Response.json({ text: "hello there", duration: 2 })
    return new Response("gone", { status: 404 })
  }) as typeof fetch

  const result = await transcribe(audio, "test-key", fetchImpl)
  assert.equal(result.text, "hello there")
})

test("rewriteText calls gpt-oss-20b, strips tags, normalizes CJK punctuation, and retries once on 429", async () => {
  let attempts = 0
  let sentBody: { model?: string; messages?: Array<{ content?: string }> } = {}
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    assert.match(String(input), /chat\/completions/)
    attempts += 1
    sentBody = JSON.parse(String(init?.body)) as typeof sentBody
    if (attempts === 1) return new Response("busy", { status: 429, headers: { "retry-after": "0" } })
    return Response.json({
      choices: [{ message: { content: "<think>fix homophones</think><text>今天解封了,明天回去工作.</text>" } }],
    })
  }) as typeof fetch

  const result = await rewriteText("今天解放放置了，明天回去工作", "proofread", "test-key", fetchImpl)
  assert.equal(attempts, 2)
  assert.equal(sentBody.model, "openai/gpt-oss-20b")
  assert.equal(result, "今天解封了，明天回去工作。")
})

test("rewriteText supports my_style with personal style and vocabulary", async () => {
  let systemPrompt = ""
  const fetchImpl = (async (_input: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { messages: Array<{ role: string; content: string }> }
    systemPrompt = body.messages[0].content
    return Response.json({ choices: [{ message: { content: "Shipped SayEase today! — Jason" } }] })
  }) as typeof fetch

  const result = await rewriteText("we shipped say ease today", "my_style", "test-key", fetchImpl, {
    style: "Short and upbeat, sign off with — Jason",
    vocabulary: ["SayEase", "Wrangler"],
  })
  assert.equal(result, "Shipped SayEase today! — Jason")
  assert.match(systemPrompt, /Short and upbeat, sign off with — Jason/)
  assert.match(systemPrompt, /SayEase, Wrangler/)
})
