#!/usr/bin/env node
/**
 * SayEase Multi-Model Benchmark Runner (Phase 2)
 *
 * Usage (from the repo root, not server/):
 *   node eval/run-bench.mjs --dry-run
 *   GROQ_API_KEY=... node eval/run-bench.mjs --profiles groq_default,groq_llama70b,groq_scout
 *   GROQ_API_KEY=... GEMINI_API_KEY=... node eval/run-bench.mjs --profiles groq_default,groq_llama70b,groq_gemini
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { formatText } from "../server/dist/ai/pipeline.js"
import { BUILTIN_PROFILES, listProfileIds, resolveProfile } from "../server/dist/ai/profiles.js"
import { computeCompositeScore, evaluateSceneCase, percentile, scoreCost, scoreLatency } from "./scoring.mjs"

const __dirname = dirname(fileURLToPath(import.meta.url))
const CASES_PATH = resolve(__dirname, "datasets", "scene_cases.json")
const REPORTS_DIR = resolve(__dirname, "reports")

// Estimated USD cost per 1,000 audio minutes (ASR + LLM combined, approximate public list pricing)
const PROFILE_EST_COST_1K_MIN = {
  groq_default: 2.0,
  groq_llama70b: 2.2,
  groq_scout: 1.5,
  groq_gemini: 1.4,
  groq_whisper_v3: 2.6,
  groq_qwen: 1.8,
  groq_gpt120b: 2.4,
  groq_gpt20b_fast: 1.8,
  deepgram_gemini: 4.8,
  openai_mini: 3.6,
  groq_asr_only: 1.0,
  groq_v3_asr_only: 1.9,
}

function parseArgs(argv) {
  const args = { profiles: [], dryRun: false, llmModel: "", tag: "latest", paceMs: 0, serial: false }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--dry-run") args.dryRun = true
    else if (argv[i] === "--serial") args.serial = true
    else if (argv[i] === "--profiles" && argv[i + 1]) {
      args.profiles = argv[++i].split(",").map((s) => s.trim()).filter(Boolean)
    } else if (argv[i] === "--llm-model" && argv[i + 1]) {
      args.llmModel = argv[++i].trim()
    } else if (argv[i] === "--pace-ms" && argv[i + 1]) {
      args.paceMs = Math.max(0, Number(argv[++i]) || 0)
    } else if (argv[i] === "--tag" && argv[i + 1]) {
      args.tag = argv[++i].trim().replace(/[^\w.-]/g, "") || "latest"
    }
  }
  return args
}

/**
 * Groups profiles by their LLM rate-limit bucket (provider + key env + model) so
 * distinct models run in parallel while profiles sharing the same model stay
 * sequential and paced to avoid HTTP 429s.
 */
export function groupProfilesByModel(profileIds, llmModelOverride = "") {
  const buckets = new Map()
  for (const id of profileIds) {
    const p = resolveProfile({ activeProfile: id, llmModel: llmModelOverride || undefined })
    const key =
      p.llm.provider === "none"
        ? `none:${id}`
        : `${p.llm.provider}:${p.llm.apiKeyEnv ?? ""}:${p.llm.model}`
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key).push(id)
  }
  return [...buckets.values()]
}

function loadSecretsFromEnv() {
  return {
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    DEEPGRAM_API_KEY: process.env.DEEPGRAM_API_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    CUSTOM_ASR_API_KEY: process.env.CUSTOM_ASR_API_KEY,
    CUSTOM_LLM_API_KEY: process.env.CUSTOM_LLM_API_KEY,
  }
}

function selectRunnableProfiles(requested, secrets, dryRun) {
  const candidates = requested.length ? requested : listProfileIds()
  const chosen = []
  for (const id of candidates) {
    const p = BUILTIN_PROFILES[id]
    if (!p) {
      console.warn(`[skip] unknown profile: ${id}`)
      continue
    }
    if (dryRun) {
      chosen.push(id)
      continue
    }
    const needKey = p.llm.provider !== "none" ? p.llm.apiKeyEnv : undefined
    if (needKey && !secrets[needKey]) {
      console.warn(`[skip] profile ${id} requires env ${needKey}`)
      continue
    }
    chosen.push(id)
  }
  return chosen
}

function mockDryRunFetch(testCase) {
  return async () => {
    const fallbackOut = testCase.input
    return Response.json({
      choices: [{ message: { content: fallbackOut } }],
      candidates: [{ content: { parts: [{ text: fallbackOut }] } }],
    })
  }
}

async function runProfile(profileId, cases, secrets, dryRun, llmModel, paceMs = 0) {
  const profile = resolveProfile({ activeProfile: profileId, llmModel: llmModel || undefined })
  const results = []
  const latencies = []

  for (let idx = 0; idx < cases.length; idx++) {
    const tc = cases[idx]
    if (idx > 0 && !dryRun && paceMs > 0) {
      await new Promise((r) => setTimeout(r, paceMs))
    }
    const fetchImpl = dryRun ? mockDryRunFetch(tc) : fetch
    const effectiveSecrets = dryRun
      ? { GROQ_API_KEY: "dry", GEMINI_API_KEY: "dry", OPENAI_API_KEY: "dry", DEEPGRAM_API_KEY: "dry" }
      : secrets

    const started = Date.now()
    let output = ""
    let errMsg = ""
    let meta = null
    try {
      const res = await formatText(tc.input, profile, effectiveSecrets, fetchImpl, {
        vocabulary: tc.vocabulary,
        sceneHint: tc.sceneHint,
      })
      output = res.text
      meta = res.meta
    } catch (err) {
      errMsg = err instanceof Error ? err.message : String(err)
    }
    const elapsedMs = Date.now() - started
    latencies.push(elapsedMs)
    const evalRes = evaluateSceneCase(tc, output)
    results.push({
      id: tc.id,
      language: tc.language,
      category: tc.category,
      elapsedMs,
      output,
      error: errMsg || undefined,
      score: evalRes.score,
      passed: evalRes.passed,
      failedChecks: evalRes.checks.filter((c) => !c.ok),
      meta,
    })
  }

  const avg = (arr) => (arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 0)
  const proofreadCases = results.filter((r) => r.category === "proofread")
  const sceneCases = results.filter((r) => !["proofread", "safety_redline"].includes(r.category))
  const safetyCases = results.filter((r) => r.category === "safety_redline")
  const enCases = results.filter((r) => r.language === "en")
  const zhCases = results.filter((r) => r.language === "zh")

  const p50Ms = percentile(latencies, 50)
  const p95Ms = percentile(latencies, 95)
  const accuracyScore = avg(proofreadCases.map((r) => r.score))
  const sceneScore = avg(sceneCases.map((r) => r.score))
  const safetyScore = avg(safetyCases.map((r) => r.score))
  const latencyScore = scoreLatency(p50Ms, p95Ms)
  const footprintScore = 100 // All cloud profiles have zero client weight footprint (mobile & desktop ready)
  const costUsd = PROFILE_EST_COST_1K_MIN[profileId] ?? 3.0
  const costScore = scoreCost(costUsd)

  const composite = computeCompositeScore({
    accuracyScore,
    latencyScore,
    sceneScore,
    safetyScore,
    footprintScore,
    costScore,
  })

  return {
    profileId,
    description: profile.description,
    llmModel: profile.llm.model,
    passCount: results.filter((r) => r.passed).length,
    totalCount: results.length,
    enPass: enCases.filter((r) => r.passed).length,
    enTotal: enCases.length,
    enAvgScore: avg(enCases.map((r) => r.score)),
    zhPass: zhCases.filter((r) => r.passed).length,
    zhTotal: zhCases.length,
    zhAvgScore: avg(zhCases.map((r) => r.score)),
    p50Ms,
    p95Ms,
    scores: { accuracyScore, latencyScore, sceneScore, safetyScore, footprintScore, costScore, composite },
    costUsdPer1kMin: costUsd,
    cases: results,
  }
}

const ANSI = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  red: "\x1b[31m",
  boldGreen: "\x1b[1;32m",
}

function rankSummaries(summaries) {
  return [...summaries].sort((a, b) => b.scores.composite - a.scores.composite)
}

function clip(text, max) {
  const value = String(text)
  if (value.length <= max) return value
  return `${value.slice(0, max - 1)}…`
}

function toneForScore(score) {
  if (score >= 90) return "green"
  if (score >= 70) return "yellow"
  return "red"
}

function toneForPass(passCount, totalCount) {
  if (totalCount > 0 && passCount === totalCount) return "green"
  if (totalCount > 0 && passCount / totalCount >= 0.8) return "yellow"
  return "red"
}

function toneForLatency(ms, goodMs, okMs) {
  if (ms <= goodMs) return "green"
  if (ms <= okMs) return "yellow"
  return "red"
}

function paint(text, tone, color) {
  if (!color || !tone || tone === "plain") return text
  const code = ANSI[tone] ?? ANSI.reset
  return `${code}${text}${ANSI.reset}`
}

function padCell(text, width, align) {
  const gap = Math.max(0, width - text.length)
  const spaces = " ".repeat(gap)
  return align === "right" ? spaces + text : text + spaces
}

/**
 * kubectl-style fixed columns. Header is bold. Pass, latency, scores, and the
 * leading total use green / yellow / red. Other cells stay plain.
 */
export function renderConsoleTable(summaries, { color = false } = {}) {
  const ranked = rankSummaries(summaries)
  const best = ranked[0]?.scores.composite
  const columns = [
    { header: "PROFILE", align: "left" },
    { header: "MODEL", align: "left" },
    { header: "PASS", align: "right" },
    { header: "P50", align: "right" },
    { header: "P95", align: "right" },
    { header: "ACC", align: "right" },
    { header: "LAT", align: "right" },
    { header: "SCENE", align: "right" },
    { header: "SAFE", align: "right" },
    { header: "COST", align: "right" },
    { header: "TOTAL", align: "right" },
  ]
  const body = ranked.map((s) => [
    { text: s.profileId, tone: "plain" },
    { text: clip(s.llmModel, 32), tone: "plain" },
    { text: `${s.passCount}/${s.totalCount}`, tone: toneForPass(s.passCount, s.totalCount) },
    { text: String(s.p50Ms), tone: toneForLatency(s.p50Ms, 700, 1500) },
    { text: String(s.p95Ms), tone: toneForLatency(s.p95Ms, 1200, 2200) },
    { text: String(s.scores.accuracyScore), tone: toneForScore(s.scores.accuracyScore) },
    { text: String(s.scores.latencyScore), tone: toneForScore(s.scores.latencyScore) },
    { text: String(s.scores.sceneScore), tone: toneForScore(s.scores.sceneScore) },
    { text: String(s.scores.safetyScore), tone: toneForScore(s.scores.safetyScore) },
    { text: `$${s.costUsdPer1kMin.toFixed(2)}`, tone: "plain" },
    { text: String(s.scores.composite), tone: s.scores.composite === best ? "boldGreen" : "plain" },
  ])
  const widths = columns.map((col, i) => Math.max(col.header.length, ...body.map((row) => row[i].text.length)))
  const header = columns
    .map((col, i) => paint(padCell(col.header, widths[i], col.align), "bold", color))
    .join("  ")
  const lines = body.map((row) =>
    row.map((cell, i) => paint(padCell(cell.text, widths[i], columns[i].align), cell.tone, color)).join("  "),
  )
  return [header, ...lines].join("\n")
}

function renderMarkdown(summaries, dryRun) {
  const lines = [
    `# SayEase Model Benchmark Report${dryRun ? " (DRY RUN)" : ""}`,
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "| Profile | LLM Model | Pass | P50 (ms) | P95 (ms) | Accuracy (25%) | Latency (25%) | Scene (25%) | Safety (10%) | Cost $/1k min | **Total** |",
    "| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
  ]
  for (const s of rankSummaries(summaries)) {
    lines.push(
      `| \`${s.profileId}\` | \`${s.llmModel}\` | ${s.passCount}/${s.totalCount} | ${s.p50Ms} | ${s.p95Ms} | ${s.scores.accuracyScore} | ${s.scores.latencyScore} | ${s.scores.sceneScore} | ${s.scores.safetyScore} | $${s.costUsdPer1kMin.toFixed(2)} | **${s.scores.composite}** |`,
    )
  }
  lines.push("", "## By language (English first)", "", "| Profile | EN Pass | EN Avg | ZH Pass | ZH Avg |", "| :--- | :---: | :---: | :---: | :---: |")
  for (const s of rankSummaries(summaries)) {
    lines.push(
      `| \`${s.profileId}\` | ${s.enPass}/${s.enTotal} | ${s.enAvgScore} | ${s.zhPass}/${s.zhTotal} | ${s.zhAvgScore} |`,
    )
  }
  return lines.join("\n")
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const cases = JSON.parse(readFileSync(CASES_PATH, "utf8"))
  const secrets = loadSecretsFromEnv()
  const profiles = selectRunnableProfiles(args.profiles, secrets, args.dryRun)
  if (!profiles.length) {
    console.error("No runnable profiles found. Set GROQ_API_KEY / GEMINI_API_KEY / OPENAI_API_KEY or pass --dry-run.")
    process.exit(1)
  }

  const groups = args.serial ? profiles.map((id) => [id]) : groupProfilesByModel(profiles, args.llmModel)
  let summaries
  if (args.serial || groups.length <= 1) {
    summaries = []
    for (const id of profiles) {
      console.log(`Running benchmark profile: ${id} (${cases.length} cases)...`)
      summaries.push(await runProfile(id, cases, secrets, args.dryRun, args.llmModel, args.paceMs))
    }
  } else {
    console.log(
      `Running ${profiles.length} profiles across ${groups.length} parallel model lanes: ${groups.map((g) => `[${g.join(" -> ")}]`).join(" | ")}`,
    )
    const nested = await Promise.all(
      groups.map(async (lane) => {
        const out = []
        for (let i = 0; i < lane.length; i++) {
          const id = lane[i]
          if (i > 0 && !args.dryRun && args.paceMs > 0) {
            await new Promise((r) => setTimeout(r, args.paceMs))
          }
          console.log(`[lane:${lane[0]}] starting ${id} (${cases.length} cases)...`)
          const summary = await runProfile(id, cases, secrets, args.dryRun, args.llmModel, args.paceMs)
          console.log(`[lane:${lane[0]}] finished ${id}: ${summary.passCount}/${summary.totalCount} total=${summary.scores.composite}`)
          out.push(summary)
        }
        return out
      }),
    )
    summaries = nested.flat()
  }

  const md = renderMarkdown(summaries, args.dryRun)
  mkdirSync(REPORTS_DIR, { recursive: true })
  writeFileSync(resolve(REPORTS_DIR, `${args.tag}.json`), JSON.stringify(summaries, null, 2))
  writeFileSync(resolve(REPORTS_DIR, `${args.tag}.md`), md + "\n")
  if (args.tag !== "latest") {
    writeFileSync(resolve(REPORTS_DIR, "latest.json"), JSON.stringify(summaries, null, 2))
    writeFileSync(resolve(REPORTS_DIR, "latest.md"), md + "\n")
  }
  const color = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR
  console.log("")
  console.log(renderConsoleTable(summaries, { color }))
  console.log("")
  for (const s of rankSummaries(summaries)) {
    console.log(`  ${s.profileId}: EN ${s.enPass}/${s.enTotal} (avg ${s.enAvgScore}) | ZH ${s.zhPass}/${s.zhTotal} (avg ${s.zhAvgScore})`)
  }
  console.log("")
  console.log(`Report: eval/reports/${args.tag}.md`)
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (invokedDirectly) {
  main().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
