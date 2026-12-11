#!/usr/bin/env node
/**
 * SayEase Multi-Model Benchmark Runner (Phase 2)
 *
 * Usage:
 *   node eval/run-bench.mjs --dry-run
 *   GROQ_API_KEY=... node eval/run-bench.mjs --profiles groq_default,groq_llama70b,groq_scout
 *   GROQ_API_KEY=... GEMINI_API_KEY=... node eval/run-bench.mjs --profiles groq_default,groq_llama70b,groq_gemini
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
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
  deepgram_gemini: 4.8,
  openai_mini: 3.6,
  groq_asr_only: 1.0,
}

function parseArgs(argv) {
  const args = { profiles: [], dryRun: false, llmModel: "", tag: "latest" }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--dry-run") args.dryRun = true
    else if (argv[i] === "--profiles" && argv[i + 1]) {
      args.profiles = argv[++i].split(",").map((s) => s.trim()).filter(Boolean)
    } else if (argv[i] === "--llm-model" && argv[i + 1]) {
      args.llmModel = argv[++i].trim()
    } else if (argv[i] === "--tag" && argv[i + 1]) {
      args.tag = argv[++i].trim().replace(/[^\w.-]/g, "") || "latest"
    }
  }
  return args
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

async function runProfile(profileId, cases, secrets, dryRun, llmModel) {
  const profile = resolveProfile({ activeProfile: profileId, llmModel: llmModel || undefined })
  const results = []
  const latencies = []

  for (const tc of cases) {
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
    p50Ms,
    p95Ms,
    scores: { accuracyScore, latencyScore, sceneScore, safetyScore, footprintScore, costScore, composite },
    costUsdPer1kMin: costUsd,
    cases: results,
  }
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
  const ranked = [...summaries].sort((a, b) => b.scores.composite - a.scores.composite)
  for (const s of ranked) {
    lines.push(
      `| \`${s.profileId}\` | \`${s.llmModel}\` | ${s.passCount}/${s.totalCount} | ${s.p50Ms} | ${s.p95Ms} | ${s.scores.accuracyScore} | ${s.scores.latencyScore} | ${s.scores.sceneScore} | ${s.scores.safetyScore} | $${s.costUsdPer1kMin.toFixed(2)} | **${s.scores.composite}** |`,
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

  const summaries = []
  for (const id of profiles) {
    console.log(`Running benchmark profile: ${id} (${cases.length} cases)...`)
    summaries.push(await runProfile(id, cases, secrets, args.dryRun, args.llmModel))
  }

  const md = renderMarkdown(summaries, args.dryRun)
  mkdirSync(REPORTS_DIR, { recursive: true })
  writeFileSync(resolve(REPORTS_DIR, `${args.tag}.json`), JSON.stringify(summaries, null, 2))
  writeFileSync(resolve(REPORTS_DIR, `${args.tag}.md`), md + "\n")
  if (args.tag !== "latest") {
    writeFileSync(resolve(REPORTS_DIR, "latest.json"), JSON.stringify(summaries, null, 2))
    writeFileSync(resolve(REPORTS_DIR, "latest.md"), md + "\n")
  }
  console.log("\n" + md)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
