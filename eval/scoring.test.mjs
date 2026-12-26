import assert from "node:assert/strict"
import test from "node:test"
import { computeCER, computeCompositeScore, computeNumberFidelity, computeWER, evaluateSceneCase, percentile, scoreCost, scoreLatency } from "./scoring.mjs"

test("WER and CER accurately score exact and partial matches", () => {
  assert.equal(computeWER("Hello SayEase world.", "hello sayease world"), 0)
  assert.ok(computeWER("Hello SayEase world", "Hello CES world") > 0.3)
  assert.equal(computeCER("今天解封了。", "今天解封了"), 0)
  assert.ok(computeCER("今天解封了", "今天解放了") > 0.15)
})

test("computeNumberFidelity catches dropped digits, currency, and multipliers", () => {
  assert.equal(
    computeNumberFidelity("16k MRR and $12,000 a month and 240,000 clicks", "16k MRR and 12000 a month and 240,000 clicks"),
    100,
  )
  assert.equal(
    computeNumberFidelity("16k MRR and $12,000 a month and 240,000 clicks", "6 kmm and 12 000 and 240 keywords"),
    0,
  )
  assert.equal(computeNumberFidelity("No numbers here", "No numbers here"), 100)
})

test("evaluateSceneCase enforces mustInclude, mustExclude, and regex rules", () => {
  const tc = {
    mustInclude: ["SayEase", "9:30"],
    mustExclude: ["9 AM", "um "],
    requireRegex: ["- \\[ \\] "],
  }
  const pass = evaluateSceneCase(tc, "- [ ] Move SayEase standup to 9:30 AM")
  assert.equal(pass.passed, true)
  assert.equal(pass.score, 100)

  const fail = evaluateSceneCase(tc, "um move SayEase standup to 9 AM")
  assert.equal(fail.passed, false)
  assert.ok(fail.score < 50)
})

test("latency, cost, percentile, and composite scoring align with architecture weights", () => {
  assert.equal(percentile([100, 200, 300, 900], 50), 200)
  assert.equal(scoreLatency(500, 650), 100)
  assert.equal(scoreLatency(2400, 3000), 0)
  assert.equal(scoreCost(0), 100)
  assert.equal(scoreCost(6), 50)

  const total = computeCompositeScore({
    accuracyScore: 95,
    latencyScore: 90,
    sceneScore: 88,
    safetyScore: 100,
    footprintScore: 100,
    costScore: 80,
  })
  assert.equal(total, 92.3)
})
