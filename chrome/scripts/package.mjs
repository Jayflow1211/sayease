import { execFileSync, execSync } from "node:child_process"
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("..", import.meta.url))
const dist = join(root, "dist")
const staging = join(root, "release", "staging")

execSync("npm run build", { cwd: root, stdio: "inherit", env: { ...process.env, SAYEASE_ENV: "release" } })
try {
  const config = readFileSync(join(dist, "config.js"), "utf8")
  const manifest = JSON.parse(readFileSync(join(dist, "manifest.json"), "utf8"))
  const problems = []
  if (/REPLACE|example\.com|127\.0\.0\.1|localhost/.test(config)) problems.push("config.release.json still has placeholder or local values")
  if (!manifest.host_permissions.every((host) => host.startsWith("https://"))) problems.push("the API address must be https")
  if (problems.length) {
    console.error(`Not packaged: ${problems.join("; ")}.`)
    process.exitCode = 1
  } else {
    const zip = join(root, "release", `sayease-${manifest.version}.zip`)
    rmSync(staging, { recursive: true, force: true })
    rmSync(zip, { force: true })
    mkdirSync(staging, { recursive: true })
    cpSync(dist, staging, { recursive: true, filter: (path) => !/\.test\.js$/.test(path) && !/[\\/]field\.js$/.test(path) })
    execFileSync("tar", ["-a", "-c", "-f", zip, "-C", staging, ...readdirSync(staging)])
    rmSync(staging, { recursive: true, force: true })
    console.log(zip)
  }
} finally {
  execSync("npm run build", { cwd: root, stdio: "ignore", env: { ...process.env, SAYEASE_ENV: "dev" } })
}
