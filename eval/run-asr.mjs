#!/usr/bin/env node
/**
 * Deepgram ASR benchmark. Reads eval/datasets/asr_cases.json and the wav files next to it.
 *
 *   $env:DEEPGRAM_API_KEY = "..."
 *   node eval/run-asr.mjs
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { computeCER, computeWER } from "./scoring.mjs"

const __dirname = dirname(fileURLToPath(import.meta.url))
const CASES_PATH = resolve(__dirname, "datasets", "asr_cases.json")
const DATA_DIR = resolve(__dirname, "datasets")
const REPORTS_DIR = resolve(__dirname, "reports")

const key = process.env.DEEPGRAM_API_KEY
if (!key) {
  console.error("Set DEEPGRAM_API_KEY in this PowerShell window first.")
  process.exit(1)
}

const cases = JSON.parse(readFileSync(CASES_PATH, "utf8"))
const missing = cases.filter((tc) => !existsSync(resolve(DATA_DIR, tc.wav)))
if (missing.length) {
  console.error("Record these 16 kHz mono wav files, then rerun:")
  for (const tc of missing) {
    console.error(`  eval/datasets/${tc.wav}`)
    console.error(`    say: ${tc.reference}`)
  }
  process.exit(1)
}

const rows = []
for (const tc of cases) {
  const wavPath = resolve(DATA_DIR, tc.wav)
  const audio = readFileSync(wavPath)
  const started = Date.now()
  const url = new URL("https://api.deepgram.com/v1/listen")
  url.searchParams.set("model", "nova-3")
  url.searchParams.set("punctuate", "true")
  url.searchParams.set("smart_format", "false")
  if (tc.language) url.searchParams.set("language", tc.language)
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Token ${key}`, "Content-Type": "audio/wav" },
    body: audio,
  })
  const elapsedMs = Date.now() - started
  const raw = await response.text()
  if (!response.ok) {
    console.error(`${tc.id}: Deepgram ${response.status} ${raw.slice(0, 180)}`)
    process.exit(1)
  }
  const parsed = JSON.parse(raw)
  const hypothesis = parsed.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? ""
  const errorRate = tc.language === "zh" ? computeCER(tc.reference, hypothesis) : computeWER(tc.reference, hypothesis)
  rows.push({ id: tc.id, language: tc.language, elapsedMs, errorRate: Math.round(errorRate * 1000) / 1000, reference: tc.reference, hypothesis })
  console.log(`${tc.id}  ${elapsedMs} ms  error=${rows.at(-1).errorRate}  ${hypothesis}`)
}

mkdirSync(REPORTS_DIR, { recursive: true })
writeFileSync(resolve(REPORTS_DIR, "deepgram-nova-3.json"), JSON.stringify(rows, null, 2))
console.log("\nWrote eval/reports/deepgram-nova-3.json")
