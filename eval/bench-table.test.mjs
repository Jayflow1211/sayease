import assert from "node:assert/strict"
import test from "node:test"
import { renderConsoleTable } from "./run-bench.mjs"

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
