import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const local = process.argv.includes("--local")
const flag = local ? "--local" : "--remote"

const raw = readFileSync(join(root, "funnel.sql"), "utf8")
const sections = []
let currentTitle = ""
let currentSql = []

for (const line of raw.split(/\r?\n/)) {
  const trimmed = line.trim()
  if (trimmed.startsWith("-- ") && /^\d+\)/.test(trimmed.slice(3))) {
    if (currentSql.length) {
      sections.push({ title: currentTitle, sql: currentSql.join("\n").trim() })
      currentSql = []
    }
    currentTitle = trimmed.slice(3)
    continue
  }
  if (trimmed.startsWith("--") || !trimmed) continue
  currentSql.push(line)
}
if (currentSql.length) {
  sections.push({ title: currentTitle, sql: currentSql.join("\n").trim() })
}

const combinedSql = sections
  .map((s) => s.sql.replace(/\s+/g, " ").trim())
  .join(" ")

const result =
  process.platform === "win32"
    ? spawnSync(
        "powershell.exe",
        ["-NoProfile", "-Command", "& npx wrangler d1 execute sayease $env:D1_FLAG --json --command $env:D1_SQL"],
        {
          cwd: root,
          encoding: "utf8",
          env: { ...process.env, D1_FLAG: flag, D1_SQL: combinedSql },
        },
      )
    : spawnSync("npx", ["wrangler", "d1", "execute", "sayease", flag, "--json", "--command", combinedSql], {
        cwd: root,
        encoding: "utf8",
      })

if (result.status !== 0) {
  console.error(result.error || result.stderr || result.stdout || `wrangler d1 execute failed (status ${result.status})`)
  process.exit(result.status ?? 1)
}

const stdout = result.stdout ?? ""
const start = stdout.indexOf("[")
const end = stdout.lastIndexOf("]")
if (start === -1 || end === -1 || end < start) {
  console.error("Unexpected wrangler output:\n", stdout)
  process.exit(1)
}

const sets = JSON.parse(stdout.slice(start, end + 1))

console.log(`\n=== SayEase D1 Metrics (${local ? "local" : "remote"}) ===`)
for (let i = 0; i < sets.length; i++) {
  const title = sections[i]?.title ?? `Query ${i + 1}`
  const rows = Array.isArray(sets[i]?.results) ? sets[i].results : []
  console.log(`\n${title}`)
  if (rows.length === 0) {
    console.log("  (no rows)")
  } else {
    console.table(rows)
  }
}
