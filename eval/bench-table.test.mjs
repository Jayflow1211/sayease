import assert from "node:assert/strict"
import test from "node:test"
import { groupProfilesByModel, renderConsoleTable } from "./run-bench.mjs"
import { planParallelE2E } from "./run-e2e.mjs"

function summary(profileId, llmModel, passCount, p50Ms, p95Ms, composite) {
  return {
    profileId,
    llmModel,
    passCount,
    totalCount: 25,
    p50Ms,
    p95Ms,
    costUsdPer1kMin: profileId === "groq_gemini" ? 1.4 : 2,
    scores: {
      accuracyScore: 69,
      latencyScore: composite > 85 ? 96 : 84,
      sceneScore: 82,
      safetyScore: 100,
      composite,
    },
  }
}

test("console table aligns columns and ranks the higher total first", () => {
  const table = renderConsoleTable(
    [
      summary("groq_default", "openai/gpt-oss-20b", 20, 1919, 3200, 82.9),
      summary("groq_gemini", "gemini-3.5-flash-lite", 25, 516, 1100, 91.2),
    ],
    { color: false },
  )
  const [header, first, second] = table.split("\n")
  assert.match(header, /^PROFILE\s+MODEL\s+PASS\s+P50\s+P95\s+ACC\s+LAT\s+SCENE\s+SAFE\s+COST\s+TOTAL$/)
  assert.equal(header.length, first.length)
  assert.equal(header.length, second.length)
  assert.match(first, /^groq_gemini\s+gemini-3\.5-flash-lite\s+25\/25\s+516\s+1100/)
  assert.match(second, /^groq_default\s+openai\/gpt-oss-20b\s+20\/25\s+1919\s+3200/)
})

test("console table paints pass, latency, and the winning total", () => {
  const table = renderConsoleTable([summary("groq_gemini", "gemini-3.5-flash-lite", 25, 516, 1100, 91.2)], { color: true })
  assert.match(table, /\x1b\[1mPROFILE/)
  assert.match(table, /\x1b\[32m25\/25/)
  assert.match(table, /\x1b\[32m\s*516/)
  assert.match(table, /\x1b\[1;32m\s*91\.2/)
  assert.doesNotMatch(table, /\x1b\[[0-9;]*m\$1\.40/)
})

test("groupProfilesByModel parallelizes distinct models and serializes shared models", () => {
  const groups = groupProfilesByModel(["groq_default", "groq_qwen", "groq_gpt120b", "groq_gpt20b_fast"])
  assert.deepEqual(groups, [
    ["groq_default", "groq_gpt20b_fast"],
    ["groq_qwen"],
    ["groq_gpt120b"],
  ])
})

test("planParallelE2E deduplicates shared ASR backends and splits LLM lanes", () => {
  const { asrLanes, llmLanes } = planParallelE2E([
    { id: "groq_qwen", enc: "pcm16" },
    { id: "groq_default", enc: "pcm16" },
    { id: "groq_gpt120b", enc: "pcm16" },
    { id: "groq_whisper_v3", enc: "pcm16" },
  ])
  // Only 2 ASR passes: whisper-large-v3-turbo (shared by 3 profiles) and whisper-large-v3
  assert.equal(asrLanes.length, 2)
  assert.deepEqual(
    asrLanes.map((l) => l.asr.model),
    ["whisper-large-v3-turbo", "whisper-large-v3"],
  )
  // 3 LLM lanes: qwen (shared by groq_qwen + groq_whisper_v3), gpt-oss-20b, gpt-oss-120b
  assert.equal(llmLanes.length, 3)
})
