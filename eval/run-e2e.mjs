#!/usr/bin/env node
/**
 * SayEase Unified End-to-End Audio Benchmark Runner
 *
 * Benchmarks real 16 kHz mono WAV files from eval/datasets/asr_cases.json across:
 *   - Phase A (parallel across distinct ASR models): runs each (asrModel, encoding) once
 *     per clip so profiles sharing the same ASR backend do not burn duplicate quota.
 *   - Phase B (parallel across distinct LLM models): formats the cached ASR transcripts
 *     through each profile's LLM in parallel rate-limit lanes (paced via --pace-ms).
 *   - Optional 16-bit PCM WAV vs 8-bit ITU-T G.711 u-law WAV A/B test (--compare-encoding).
 *   - Optional local sherpa-onnx model via desktop/cmd/asr-bench (--local-model + --local-model-dir),
 *     running concurrently with cloud lanes.
 *
 * Usage (from repo root, after `cd server && npm run build`):
 *   node eval/run-e2e.mjs --profiles groq_qwen,groq_whisper_v3,groq_default,groq_gpt120b --pace-ms 6000 --tag step1-cloud-6clips
 *   node eval/run-e2e.mjs --profiles groq_default,groq_qwen --compare-encoding --pace-ms 6000 --tag step1-encoding
 *   node eval/run-e2e.mjs --local-model parakeet-tdt-0.6b-v3-int8 --local-model-dir "$env:APPDATA\SayEase\models\parakeet-tdt-0.6b-v3-int8" --tag step1-local
 */
import { execFileSync } from "node:child_process"
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { dictateAudio, formatText, isMostlyCjk, sanitizeLanguage } from "../server/dist/ai/pipeline.js"
import { BUILTIN_PROFILES, listProfileIds, resolveProfile } from "../server/dist/ai/profiles.js"
import { runASR } from "../server/dist/ai/providers.js"
import { computeCER, computeNumberFidelity, computeWER, percentile } from "./scoring.mjs"

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(__dirname, "..")
const DATA_DIR = resolve(__dirname, "datasets")
const CASES_PATH = resolve(DATA_DIR, "asr_cases.json")
const REPORTS_DIR = resolve(__dirname, "reports")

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
  const args = {
    profiles: [],
    compareEncoding: false,
    localModel: "",
    localModelDir: "",
    casesPath: CASES_PATH,
    tag: "e2e-latest",
    paceMs: 0,
    serial: false,
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === "--compare-encoding") args.compareEncoding = true
    else if (a === "--serial") args.serial = true
    else if (a === "--profiles" && argv[i + 1]) {
      args.profiles = argv[++i].split(",").map((s) => s.trim()).filter(Boolean)
    } else if (a === "--local-model" && argv[i + 1]) {
      args.localModel = argv[++i].trim()
    } else if (a === "--local-model-dir" && argv[i + 1]) {
      args.localModelDir = argv[++i].trim()
    } else if (a === "--cases" && argv[i + 1]) {
      args.casesPath = resolve(argv[++i])
    } else if (a === "--pace-ms" && argv[i + 1]) {
      args.paceMs = Math.max(0, Number(argv[++i]) || 0)
    } else if (a === "--tag" && argv[i + 1]) {
      args.tag = argv[++i].trim().replace(/[^\w.-]/g, "") || "e2e-latest"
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

function sleep(ms) {
  return ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve()
}

function linearToMuLaw(sample) {
  const bias = 0x84
  const clip = 32635
  let sign = 0
  let s = sample
  if (s < 0) {
    sign = 0x80
    s = -s
  }
  if (s > clip) s = clip
  s += bias
  let exp = 7
  for (let mask = 0x4000; exp > 0 && (s & mask) === 0; exp--) {
    mask >>= 1
  }
  const mant = (s >> (exp + 3)) & 0x0f
  return (~(sign | (exp << 4) | mant)) & 0xff
}

/**
 * Converts a 16-bit PCM RIFF WAV buffer into an 8-bit ITU-T G.711 u-law WAV buffer
 * matching desktop/infra/asr/remote/client.go encodeMuLawWAV16k for A/B testing.
 */
export function transcodePcm16WavToMuLaw(wavBuf) {
  if (wavBuf.length < 44 || wavBuf.toString("ascii", 0, 4) !== "RIFF" || wavBuf.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("expected RIFF WAVE input")
  }
  let offset = 12
  let sampleRate = 16000
  let channels = 1
  let bitsPerSample = 16
  let dataStart = -1
  let dataSize = 0
  while (offset + 8 <= wavBuf.length) {
    const id = wavBuf.toString("ascii", offset, offset + 4)
    const size = wavBuf.readUInt32LE(offset + 4)
    const body = offset + 8
    if (id === "fmt " && size >= 16) {
      const formatTag = wavBuf.readUInt16LE(body)
      if (formatTag !== 1) throw new Error(`expected PCM format tag 1, got ${formatTag}`)
      channels = wavBuf.readUInt16LE(body + 2)
      sampleRate = wavBuf.readUInt32LE(body + 4)
      bitsPerSample = wavBuf.readUInt16LE(body + 14)
      if (bitsPerSample !== 16) throw new Error(`expected 16-bit PCM WAV, got ${bitsPerSample}-bit`)
    } else if (id === "data") {
      dataStart = body
      dataSize = Math.min(size, wavBuf.length - body)
      break
    }
    offset = body + size + (size % 2)
  }
  if (dataStart < 0) throw new Error("WAV data chunk not found")
  const sampleCount = Math.floor(dataSize / 2)
  const out = Buffer.alloc(58 + sampleCount)
  out.write("RIFF", 0, "ascii")
  out.writeUInt32LE(50 + sampleCount, 4)
  out.write("WAVE", 8, "ascii")
  out.write("fmt ", 12, "ascii")
  out.writeUInt32LE(18, 16)
  out.writeUInt16LE(7, 20) // WAVE_FORMAT_MULAW
  out.writeUInt16LE(channels, 22)
  out.writeUInt32LE(sampleRate, 24)
  out.writeUInt32LE(sampleRate * channels, 28)
  out.writeUInt16LE(channels, 32)
  out.writeUInt16LE(8, 34)
  out.writeUInt16LE(0, 36)
  out.write("fact", 38, "ascii")
  out.writeUInt32LE(4, 42)
  out.writeUInt32LE(sampleCount, 46)
  out.write("data", 50, "ascii")
  out.writeUInt32LE(sampleCount, 54)
  for (let i = 0; i < sampleCount; i++) {
    out[58 + i] = linearToMuLaw(wavBuf.readInt16LE(dataStart + i * 2))
  }
  return out
}

function errorRateForCase(tc, hypothesis) {
  return tc.language === "zh" ? computeCER(tc.reference, hypothesis) : computeWER(tc.reference, hypothesis)
}

function asrBucketKey(profile) {
  return `${profile.asr.provider}:${profile.asr.apiKeyEnv ?? ""}:${profile.asr.model}`
}

function llmBucketKey(profile, fallbackId) {
  if (profile.llm.provider === "none") return `none:${fallbackId}`
  return `${profile.llm.provider}:${profile.llm.apiKeyEnv ?? ""}:${profile.llm.model}`
}

/**
 * Plans parallel ASR and LLM lanes for E2E jobs so identical ASR backends run once
 * per (model, encoding, clip) and distinct models execute concurrently without
 * tripping per-model rate limits.
 */
export function planParallelE2E(jobs) {
  const asrMap = new Map()
  const llmMap = new Map()
  for (const job of jobs) {
    const profile = resolveProfile({ activeProfile: job.id })
    const aKey = asrBucketKey(profile)
    const aEncKey = `${aKey}|${job.enc}`
    if (!asrMap.has(aKey)) asrMap.set(aKey, { asrKey: aKey, asr: profile.asr, encodings: new Set(), sampleId: job.id })
    asrMap.get(aKey).encodings.add(job.enc)

    const lKey = llmBucketKey(profile, job.id)
    if (!llmMap.has(lKey)) llmMap.set(lKey, [])
    llmMap.get(lKey).push({ ...job, asrCacheKey: aEncKey })
  }
  return {
    asrLanes: [...asrMap.values()].map((item) => ({ ...item, encodings: [...item.encodings] })),
    llmLanes: [...llmMap.values()],
  }
}

function selectCloudProfiles(requested, secrets) {
  const candidates = requested.length ? requested : listProfileIds()
  const chosen = []
  for (const id of candidates) {
    const p = BUILTIN_PROFILES[id]
    if (!p) {
      console.warn(`[skip] unknown profile: ${id}`)
      continue
    }
    const needAsr = p.asr.apiKeyEnv
    const needLlm = p.llm.provider !== "none" ? p.llm.apiKeyEnv : undefined
    if (needAsr && !secrets[needAsr]) {
      console.warn(`[skip] profile ${id} requires env ${needAsr}`)
      continue
    }
    if (needLlm && !secrets[needLlm]) {
      console.warn(`[skip] profile ${id} requires env ${needLlm}`)
      continue
    }
    chosen.push(id)
  }
  return chosen
}

function summarizeRun(label, encoding, costUsdPer1kMin, rows) {
  const okRows = rows.filter((r) => !r.error)
  const avg = (arr) => (arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 1000) / 1000 : 0)
  const avgInt = (arr) => (arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 0)
  return {
    label,
    encoding,
    okCount: okRows.length,
    totalCount: rows.length,
    avgErr: avg(okRows.map((r) => r.errorRate)),
    avgNumFidelity: avgInt(okRows.map((r) => r.numFidelity)),
    p50AsrMs: percentile(okRows.map((r) => r.asrMs), 50),
    p50LlmMs: percentile(okRows.map((r) => r.llmMs), 50),
    p50TotalMs: percentile(okRows.map((r) => r.totalMs), 50),
    p95TotalMs: percentile(okRows.map((r) => r.totalMs), 95),
    avgBytes: avgInt(rows.map((r) => r.bytes)),
    costUsdPer1kMin,
    cases: rows,
  }
}

async function runCloudProfileSerial(profileId, encoding, cases, baseDir, secrets, paceMs = 0) {
  const profile = resolveProfile({ activeProfile: profileId })
  const rows = []
  for (let idx = 0; idx < cases.length; idx++) {
    const tc = cases[idx]
    if (idx > 0 && paceMs > 0) await sleep(paceMs)
    const pcmBuf = readFileSync(resolve(baseDir, tc.wav))
    const payload = encoding === "mulaw8" ? transcodePcm16WavToMuLaw(pcmBuf) : pcmBuf
    const blob = new Blob([payload], { type: "audio/wav" })
    const started = Date.now()
    try {
      const res = await dictateAudio(blob, profile, secrets, fetch, {
        vocabulary: tc.vocabulary ?? [],
        language: tc.language,
      })
      rows.push({
        id: tc.id,
        language: tc.language,
        bytes: payload.length,
        asrMs: res.meta.asrMs,
        llmMs: res.meta.llmMs,
        totalMs: Date.now() - started,
        errorRate: Math.round(errorRateForCase(tc, res.text) * 1000) / 1000,
        numFidelity: computeNumberFidelity(tc.reference, res.text),
        reference: tc.reference,
        rawText: res.rawText,
        hypothesis: res.text,
      })
    } catch (err) {
      rows.push({
        id: tc.id,
        language: tc.language,
        bytes: payload.length,
        asrMs: 0,
        llmMs: 0,
        totalMs: Date.now() - started,
        errorRate: 1,
        numFidelity: 0,
        reference: tc.reference,
        hypothesis: "",
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }
  return summarizeRun(profileId, encoding, PROFILE_EST_COST_1K_MIN[profileId] ?? 3.0, rows)
}

async function runAsrLane(lane, cases, baseDir, secrets, paceMs) {
  const cache = new Map() // `${asrCacheKey}::${tc.id}` -> { rawText, asrMs, bytes, error? }
  let step = 0
  for (const enc of lane.encodings) {
    const cacheKey = `${lane.asrKey}|${enc}`
    console.log(`[asr:${lane.asr.model}] transcribing [${enc}] (${cases.length} clips)...`)
    for (const tc of cases) {
      if (step > 0 && paceMs > 0) await sleep(paceMs)
      step++
      const pcmBuf = readFileSync(resolve(baseDir, tc.wav))
      const payload = enc === "mulaw8" ? transcodePcm16WavToMuLaw(pcmBuf) : pcmBuf
      const blob = new Blob([payload], { type: "audio/wav" })
      const lang = sanitizeLanguage(tc.language)
      const vocab = tc.vocabulary ?? []
      const started = Date.now()
      try {
        let asr = await runASR(blob, lane.asr, secrets, fetch, { vocabulary: vocab, language: lang })
        if (lang === "en" && isMostlyCjk(asr.text)) {
          if (paceMs > 0) await sleep(paceMs)
          const retry = await runASR(blob, lane.asr, secrets, fetch, { vocabulary: vocab, language: "en" })
          if (retry.text.trim() && !isMostlyCjk(retry.text)) asr = retry
        }
        cache.set(`${cacheKey}::${tc.id}`, {
          rawText: asr.text.trim(),
          asrMs: Math.max(0, Date.now() - started),
          bytes: payload.length,
        })
      } catch (err) {
        cache.set(`${cacheKey}::${tc.id}`, {
          rawText: "",
          asrMs: 0,
          bytes: payload.length,
          error: err instanceof Error ? err.message : String(err),
        })
      }
    }
    console.log(`[asr:${lane.asr.model}] finished [${enc}]`)
  }
  return cache
}

async function runLlmLane(lane, cases, asrCache, secrets, paceMs) {
  const summaries = []
  let reqCount = 0
  for (const job of lane) {
    const profile = resolveProfile({ activeProfile: job.id })
    const rows = []
    console.log(`[llm:${profile.llm.model}] formatting ${job.id} [${job.enc}] (${cases.length} clips)...`)
    for (const tc of cases) {
      const asrEntry = asrCache.get(`${job.asrCacheKey}::${tc.id}`)
      if (!asrEntry || asrEntry.error) {
        rows.push({
          id: tc.id,
          language: tc.language,
          bytes: asrEntry?.bytes ?? 0,
          asrMs: 0,
          llmMs: 0,
          totalMs: 0,
          errorRate: 1,
          numFidelity: 0,
          reference: tc.reference,
          rawText: "",
          hypothesis: "",
          error: asrEntry?.error ?? "missing ASR cache entry",
        })
        continue
      }
      if (profile.llm.provider !== "none" && asrEntry.rawText.trim()) {
        if (reqCount > 0 && paceMs > 0) await sleep(paceMs)
        reqCount++
      }
      const started = Date.now()
      try {
        const res = await formatText(asrEntry.rawText, profile, secrets, fetch, {
          vocabulary: tc.vocabulary ?? [],
          language: tc.language,
        })
        const llmMs = res.meta.fastPath ? 0 : Math.max(0, res.meta.llmMs || Date.now() - started)
        rows.push({
          id: tc.id,
          language: tc.language,
          bytes: asrEntry.bytes,
          asrMs: asrEntry.asrMs,
          llmMs,
          totalMs: asrEntry.asrMs + llmMs,
          errorRate: Math.round(errorRateForCase(tc, res.text) * 1000) / 1000,
          numFidelity: computeNumberFidelity(tc.reference, res.text),
          reference: tc.reference,
          rawText: asrEntry.rawText,
          hypothesis: res.text,
        })
      } catch (err) {
        rows.push({
          id: tc.id,
          language: tc.language,
          bytes: asrEntry.bytes,
          asrMs: asrEntry.asrMs,
          llmMs: 0,
          totalMs: asrEntry.asrMs,
          errorRate: 1,
          numFidelity: 0,
          reference: tc.reference,
          rawText: asrEntry.rawText,
          hypothesis: "",
          error: err instanceof Error ? err.message : String(err),
        })
      }
    }
    const summary = summarizeRun(job.id, job.enc, PROFILE_EST_COST_1K_MIN[job.id] ?? 3.0, rows)
    console.log(`[llm:${profile.llm.model}] finished ${job.id} [${job.enc}]: err=${summary.avgErr.toFixed(3)} num=${summary.avgNumFidelity}%`)
    summaries.push(summary)
  }
  return summaries
}

function prepareLocalBenchBinary(desktopDir, env) {
  const binDir = mkdtempSync(join(tmpdir(), "sayease-asr-bench-"))
  const exeName = process.platform === "win32" ? "asr-bench.exe" : "asr-bench"
  const exePath = join(binDir, exeName)
  if (process.platform === "win32") {
    // Copy sherpa-onnx & matching onnxruntime DLLs beside the binary so Windows does
    // not load an older System32\onnxruntime.dll ahead of PATH.
    const modCache = execFileSync("go", ["env", "GOMODCACHE"], { cwd: desktopDir, env, encoding: "utf8" }).trim()
    const modDir = join(modCache, "github.com", "k2-fsa")
    if (existsSync(modDir)) {
      const winMod = readdirSync(modDir).find((n) => n.startsWith("sherpa-onnx-go-windows@"))
      if (winMod) {
        const archDir = process.arch === "arm64" ? "aarch64-pc-windows-gnu" : "x86_64-pc-windows-gnu"
        const dllDir = join(modDir, winMod, "lib", archDir)
        if (existsSync(dllDir)) {
          for (const f of readdirSync(dllDir)) {
            if (f.endsWith(".dll")) copyFileSync(join(dllDir, f), join(binDir, f))
          }
        }
      }
    }
  }
  execFileSync("go", ["build", "-o", exePath, "./cmd/asr-bench"], { cwd: desktopDir, env, encoding: "utf8", timeout: 120_000 })
  return { binDir, exePath }
}

function runLocalModel(modelId, modelDir, cases, baseDir) {
  const desktopDir = resolve(REPO_ROOT, "desktop")
  const env = { ...process.env }
  if (!env.GOROOT && existsSync("C:\\Program Files\\Go")) {
    env.GOROOT = "C:\\Program Files\\Go"
  }
  env.CGO_ENABLED = "1"
  const { binDir, exePath } = prepareLocalBenchBinary(desktopDir, env)
  const rows = []
  try {
    for (const tc of cases) {
      const wavPath = resolve(baseDir, tc.wav)
      const buf = readFileSync(wavPath)
      const started = Date.now()
      try {
        const out = execFileSync(
          exePath,
          ["--model", modelId, "--model-dir", modelDir, "--wav", wavPath],
          { cwd: desktopDir, env, encoding: "utf8", timeout: 120_000 },
        )
        const text = (out.match(/^text:[ \t]*(.*)$/m)?.[1] ?? "").trim()
        const inferMs = Number(out.match(/^infer_ms:\s*(\d+)/m)?.[1] ?? 0)
        rows.push({
          id: tc.id,
          language: tc.language,
          bytes: buf.length,
          asrMs: inferMs,
          llmMs: 0,
          totalMs: inferMs || Date.now() - started,
          errorRate: Math.round(errorRateForCase(tc, text) * 1000) / 1000,
          numFidelity: computeNumberFidelity(tc.reference, text),
          reference: tc.reference,
          rawText: text,
          hypothesis: text,
        })
      } catch (err) {
        rows.push({
          id: tc.id,
          language: tc.language,
          bytes: buf.length,
          asrMs: 0,
          llmMs: 0,
          totalMs: Date.now() - started,
          errorRate: 1,
          numFidelity: 0,
          reference: tc.reference,
          hypothesis: "",
          error: err instanceof Error ? err.message : String(err),
        })
      }
    }
  } finally {
    rmSync(binDir, { recursive: true, force: true })
  }
  return summarizeRun(`local:${modelId}`, "local_wav", 0, rows)
}

function renderMarkdown(summaries) {
  const ranked = [...summaries].sort((a, b) => a.avgErr - b.avgErr || a.p50TotalMs - b.p50TotalMs)
  const lines = [
    "# SayEase E2E Audio Benchmark Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "| Profile | Encoding | OK | Avg WER/CER | Num Fidelity | P50 ASR (ms) | P50 LLM (ms) | P50 Total (ms) | P95 Total (ms) | Avg Bytes | Cost $/1k min |",
    "| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
  ]
  for (const s of ranked) {
    lines.push(
      `| \`${s.label}\` | \`${s.encoding}\` | ${s.okCount}/${s.totalCount} | ${s.avgErr.toFixed(3)} | ${s.avgNumFidelity}% | ${s.p50AsrMs} | ${s.p50LlmMs} | ${s.p50TotalMs} | ${s.p95TotalMs} | ${s.avgBytes} | $${s.costUsdPer1kMin.toFixed(2)} |`,
    )
  }
  lines.push("", "## Per-clip outputs")
  for (const s of ranked) {
    lines.push("", `### \`${s.label}\` (\`${s.encoding}\`)`)
    for (const c of s.cases) {
      const status = c.error ? `ERROR: ${c.error}` : `err=${c.errorRate} num=${c.numFidelity}% total=${c.totalMs}ms`
      lines.push(`- **${c.id}** (${status})`)
      lines.push(`  - ref: ${c.reference}`)
      lines.push(`  - hyp: ${c.hypothesis || "(empty)"}`)
    }
  }
  return lines.join("\n")
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const cases = JSON.parse(readFileSync(args.casesPath, "utf8"))
  const baseDir = dirname(args.casesPath)
  const secrets = loadSecretsFromEnv()
  const summaries = []

  const cloudProfiles = args.profiles.length || !args.localModel ? selectCloudProfiles(args.profiles, secrets) : []
  const encodings = args.compareEncoding ? ["pcm16", "mulaw8"] : ["pcm16"]
  const jobs = []
  for (const id of cloudProfiles) {
    for (const enc of encodings) jobs.push({ id, enc })
  }

  const cloudTask = async () => {
    if (!jobs.length) return []
    if (args.serial) {
      const out = []
      for (let i = 0; i < jobs.length; i++) {
        const { id, enc } = jobs[i]
        if (i > 0 && args.paceMs > 0) await sleep(args.paceMs)
        console.log(`Running E2E profile (serial): ${id} [${enc}] (${cases.length} clips)...`)
        out.push(await runCloudProfileSerial(id, enc, cases, baseDir, secrets, args.paceMs))
      }
      return out
    }
    const { asrLanes, llmLanes } = planParallelE2E(jobs)
    console.log(
      `Phase A: ${asrLanes.length} parallel ASR lane(s) (deduplicated across ${jobs.length} jobs): ${asrLanes.map((l) => `${l.asr.model}[${l.encodings.join(",")}]`).join(" | ")}`,
    )
    const asrCaches = await Promise.all(asrLanes.map((lane) => runAsrLane(lane, cases, baseDir, secrets, args.paceMs)))
    const mergedCache = new Map()
    for (const c of asrCaches) {
      for (const [k, v] of c) mergedCache.set(k, v)
    }
    console.log(
      `Phase B: ${llmLanes.length} parallel LLM lane(s): ${llmLanes.map((l) => `[${l.map((j) => `${j.id}:${j.enc}`).join(" -> ")}]`).join(" | ")}`,
    )
    const nested = await Promise.all(llmLanes.map((lane) => runLlmLane(lane, cases, mergedCache, secrets, args.paceMs)))
    return nested.flat()
  }

  const localTask = async () => {
    if (!(args.localModel && args.localModelDir)) return []
    console.log(`Running local model: ${args.localModel} (${cases.length} clips)...`)
    return [runLocalModel(args.localModel, args.localModelDir, cases, baseDir)]
  }

  const [cloudResults, localResults] = await Promise.all([cloudTask(), localTask()])
  summaries.push(...cloudResults, ...localResults)

  if (!summaries.length) {
    console.error("No runnable cloud profiles or local model provided. Set API keys or pass --local-model and --local-model-dir.")
    process.exit(1)
  }

  const md = renderMarkdown(summaries)
  mkdirSync(REPORTS_DIR, { recursive: true })
  writeFileSync(resolve(REPORTS_DIR, `${args.tag}.json`), JSON.stringify(summaries, null, 2))
  writeFileSync(resolve(REPORTS_DIR, `${args.tag}.md`), md + "\n")
  console.log("\n" + md + "\n")
  console.log(`Saved: eval/reports/${args.tag}.md`)
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (invokedDirectly) {
  main().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
