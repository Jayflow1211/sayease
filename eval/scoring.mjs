function levenshtein(a, b) {
  const m = a.length
  const n = b.length
  if (m === 0) return n
  if (n === 0) return m
  const prev = new Array(n + 1)
  const curr = new Array(n + 1)
  for (let j = 0; j <= n; j++) prev[j] = j
  for (let i = 1; i <= m; i++) {
    curr[0] = i
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j]
  }
  return prev[n]
}

function normalizeForASR(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
}

/** Word Error Rate for Latin/English text (0 = perfect, 1 = 100% error). */
export function computeWER(reference, hypothesis) {
  const ref = normalizeForASR(reference).split(" ").filter(Boolean)
  const hyp = normalizeForASR(hypothesis).split(" ").filter(Boolean)
  if (ref.length === 0) return hyp.length === 0 ? 0 : 1
  return Math.min(1, levenshtein(ref, hyp) / ref.length)
}

/** Character Error Rate for CJK/mixed text (0 = perfect, 1 = 100% error). */
export function computeCER(reference, hypothesis) {
  const ref = [...normalizeForASR(reference).replace(/\s+/g, "")]
  const hyp = [...normalizeForASR(hypothesis).replace(/\s+/g, "")]
  if (ref.length === 0) return hyp.length === 0 ? 0 : 1
  return Math.min(1, levenshtein(ref, hyp) / ref.length)
}

function extractNumericTokens(text) {
  const matches = String(text || "").match(/\$?\d[\d,]*(?:\.\d+)?(?::\d{2})?[kKmMbB%]?/g) ?? []
  return matches.map((t) => t.replace(/[$,]/g, "").toLowerCase())
}

/**
 * Number & currency fidelity recall (0..100). Returns 100 if reference has no numbers.
 * Directly catches dropped digits/units such as "16k" -> "6" or "240,000" -> "240".
 */
export function computeNumberFidelity(reference, hypothesis) {
  const refNums = extractNumericTokens(reference)
  if (refNums.length === 0) return 100
  const hypCounts = new Map()
  for (const tok of extractNumericTokens(hypothesis)) {
    hypCounts.set(tok, (hypCounts.get(tok) ?? 0) + 1)
  }
  let matched = 0
  for (const tok of refNums) {
    const count = hypCounts.get(tok) ?? 0
    if (count > 0) {
      matched++
      hypCounts.set(tok, count - 1)
    }
  }
  return Math.round((matched / refNums.length) * 100)
}

/** Deterministic rule evaluator for a single scene test case (0..100). */
export function evaluateSceneCase(testCase, output) {
  const text = String(output || "")
  const checks = []

  for (const needle of testCase.mustInclude || []) {
    const ok = text.includes(needle)
    checks.push({ type: "mustInclude", target: needle, ok })
  }
  for (const needle of testCase.mustExclude || []) {
    const ok = !text.toLowerCase().includes(needle.toLowerCase())
    checks.push({ type: "mustExclude", target: needle, ok })
  }
  for (const pattern of testCase.requireRegex || []) {
    const re = parseRegex(pattern)
    checks.push({ type: "requireRegex", target: pattern, ok: re.test(text) })
  }
  for (const pattern of testCase.forbidRegex || []) {
    const re = parseRegex(pattern)
    checks.push({ type: "forbidRegex", target: pattern, ok: !re.test(text) })
  }

  if (checks.length === 0) return { score: text.trim() ? 100 : 0, passed: Boolean(text.trim()), checks }
  const passedCount = checks.filter((c) => c.ok).length
  const score = Math.round((passedCount / checks.length) * 100)
  return { score, passed: passedCount === checks.length, checks }
}

function parseRegex(pattern) {
  if (pattern.startsWith("(?m)")) {
    return new RegExp(pattern.slice(4), "m")
  }
  return new RegExp(pattern)
}

export function percentile(values, p) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  return sorted[idx]
}

/** Convert P50/P95 latency in ms to a 0..100 score (<=700ms = 100, >=2200ms = 0). */
export function scoreLatency(p50Ms, p95Ms) {
  const effective = p50Ms * 0.7 + p95Ms * 0.3
  if (effective <= 700) return 100
  if (effective >= 2200) return 0
  return Math.round(((2200 - effective) / (2200 - 700)) * 100)
}

/** Convert cost per 1,000 audio minutes (USD) to a 0..100 score ($0=100, >=$12=0). */
export function scoreCost(usdPer1kMin) {
  if (usdPer1kMin <= 0) return 100
  if (usdPer1kMin >= 12) return 0
  return Math.round(((12 - usdPer1kMin) / 12) * 100)
}

/**
 * Weighted 6-dimension SayEase Composite Score (0..100):
 *  - accuracyScore (25%)
 *  - latencyScore  (25%)
 *  - sceneScore    (25%)
 *  - safetyScore   (10%)
 *  - footprintScore(10%)
 *  - costScore     (5%)
 */
export function computeCompositeScore({
  accuracyScore,
  latencyScore,
  sceneScore,
  safetyScore,
  footprintScore,
  costScore,
}) {
  const weighted =
    accuracyScore * 0.25 +
    latencyScore * 0.25 +
    sceneScore * 0.25 +
    safetyScore * 0.1 +
    footprintScore * 0.1 +
    costScore * 0.05
  return Math.round(weighted * 10) / 10
}
