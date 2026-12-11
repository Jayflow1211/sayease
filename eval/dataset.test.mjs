import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { computeCompositeScore } from "./scoring.mjs"

const sceneCases = JSON.parse(readFileSync(new URL("./datasets/scene_cases.json", import.meta.url), "utf8"))
const asrCases = JSON.parse(readFileSync(new URL("./datasets/asr_cases.json", import.meta.url), "utf8"))

const SCENE_CATEGORIES = new Set([
  "proofread",
  "self_correction",
  "email",
  "todolist",
  "summary",
  "code",
  "chat",
  "safety_redline",
])

test("scene cases cover the Phase 2 categories with unique ids", () => {
  assert.ok(sceneCases.length >= 25, `expected at least 25 scene cases, got ${sceneCases.length}`)
  const ids = new Set()
  const categories = new Set()
  for (const item of sceneCases) {
    assert.equal(typeof item.id, "string")
    assert.equal(ids.has(item.id), false, `duplicate id ${item.id}`)
    ids.add(item.id)
    assert.ok(SCENE_CATEGORIES.has(item.category), `unknown category ${item.category}`)
    categories.add(item.category)
    assert.ok(item.input.trim().length > 0)
    const checks = (item.mustInclude?.length ?? 0) + (item.mustExclude?.length ?? 0) + (item.requireRegex?.length ?? 0) + (item.forbidRegex?.length ?? 0)
    assert.ok(checks > 0, `${item.id} has no checks`)
  }
  for (const required of ["proofread", "self_correction", "email", "todolist", "summary", "code", "safety_redline"]) {
    assert.equal(categories.has(required), true, `missing category ${required}`)
  }
})

test("asr manifest names a wav and a reference for each clip", () => {
  assert.ok(asrCases.length >= 3)
  for (const item of asrCases) {
    assert.match(item.wav, /^asr\/.+\.wav$/)
    assert.ok(item.reference.trim().length > 0)
    assert.ok(item.language === "en" || item.language === "zh")
  }
})

test("composite score keeps the documented weights", () => {
  assert.equal(
    computeCompositeScore({
      accuracyScore: 100,
      latencyScore: 0,
      sceneScore: 100,
      safetyScore: 100,
      footprintScore: 100,
      costScore: 100,
    }),
    75,
  )
})
