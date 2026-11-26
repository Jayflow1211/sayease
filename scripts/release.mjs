import { execFileSync, spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import {
  accessToken,
  checkoutReady,
  loadCredentialFile,
  publishItem,
  readStoreCredentials,
  uploadPackage,
  waitUntilUploaded,
} from "./chrome-webstore.mjs"

const root = fileURLToPath(new URL("..", import.meta.url))
const chrome = join(root, "chrome")
const server = join(root, "server")
const deploy = process.argv.includes("--deploy")
const full = process.argv.includes("--full")
const store = process.argv.includes("--store")
const placeholder = /REPLACE|example\.com|127\.0\.0\.1|localhost/i

function run(command, args, cwd) {
  const onWindows = process.platform === "win32"
  const result = spawnSync(
    onWindows ? "cmd.exe" : command,
    onWindows ? ["/d", "/s", "/c", command, ...args] : args,
    { cwd, stdio: "inherit", env: process.env },
  )
  if (result.status !== 0) fail(`${command} ${args.join(" ")} failed in ${cwd}`)
}

function fail(message) {
  console.error(`\nRelease stopped: ${message}`)
  process.exit(1)
}

async function checkApi(api) {
  const url = `${api.replace(/\/+$/, "")}/v1/status`
  let response
  try {
    response = await fetch(url)
  } catch (error) {
    fail(`cannot reach ${url}: ${error instanceof Error ? error.message : error}`)
  }
  const body = await response.text()
  if (!body.includes("bad_install_id")) fail(`${url} returned ${response.status} ${body.slice(0, 180)}`)
  console.log(`API online: ${url} -> bad_install_id`)
}

async function checkPrivacy(url, email) {
  let response
  try {
    response = await fetch(url)
  } catch (error) {
    fail(`cannot open privacy policy ${url}: ${error instanceof Error ? error.message : error}`)
  }
  if (!response.ok) fail(`privacy policy ${url} returned ${response.status}`)
  const body = await response.text()
  if (!body.includes("SayEase Privacy Policy")) fail("privacy policy page does not contain the SayEase policy")
  if (!body.includes(email)) fail("privacy policy page does not contain the release contact email")
  console.log(`Privacy policy online: ${url}`)
}

function verifyZip(api) {
  const manifest = JSON.parse(readFileSync(join(chrome, "static", "manifest.json"), "utf8"))
  const zip = join(chrome, "release", `sayease-${manifest.version}.zip`)
  const configJs = execFileSync("tar", ["-xOf", zip, "config.js"], { encoding: "utf8" })
  const manifestJson = execFileSync("tar", ["-xOf", zip, "manifest.json"], { encoding: "utf8" })
  if (!configJs.includes(`"${api}"`) && !configJs.includes(`"${api.replace(/\/+$/, "")}"`)) {
    fail(`zip config does not point at ${api}`)
  }
  if (placeholder.test(configJs)) fail("zip config.js still contains a placeholder or local address")
  if (!manifestJson.includes(`${api.replace(/\/+$/, "")}/*`)) fail("zip manifest host permission does not match the API")
  console.log(`Package checked: ${zip}`)
}

const release = JSON.parse(readFileSync(join(chrome, "config.release.json"), "utf8"))
for (const [key, value] of Object.entries(release)) {
  if (typeof value !== "string" || placeholder.test(value)) fail(`chrome/config.release.json ${key} is still a placeholder or local address`)
}
if (!release.api.startsWith("https://")) fail("chrome/config.release.json api must be https")

console.log("Checking the live API and privacy policy...")
await checkApi(release.api)
await checkPrivacy(release.privacy, release.contact)

console.log("Running server tests...")
run("npm", ["test"], server)

if (deploy) {
  const wrangler = readFileSync(join(server, "wrangler.toml"), "utf8")
  if (placeholder.test(wrangler.match(/database_id\s*=\s*"([^"]+)"/)?.[1] ?? "REPLACE")) {
    fail("server/wrangler.toml database_id is not set. Create D1 before --deploy.")
  }
  console.log("Deploying the Worker...")
  run("npm", ["run", "deploy"], server)
  await checkApi(release.api)
}

if (full) {
  console.log("Running the extension end-to-end test...")
  run("npm", ["run", "e2e:extension"], chrome)
}

console.log("Packaging the release zip...")
run("npm", ["run", "package"], chrome)
const api = release.api.replace(/\/+$/, "")
verifyZip(api)
console.log("Release package is ready. Load the extracted zip in Chrome. Do not reload chrome/dist; that folder is the dev build.")
if (store) await submitStore(api)

async function submitStore() {
  run("node", ["--test", "scripts/chrome-webstore.test.mjs"], root)
  const { creds, missing } = readStoreCredentials(process.env, loadCredentialFile(join(chrome, ".store.local")))
  if (missing.length) {
    fail(`missing Chrome Web Store credentials: ${missing.join(", ")}. Copy chrome/.store.local.example and follow release.md.`)
  }
  const version = JSON.parse(readFileSync(join(chrome, "static", "manifest.json"), "utf8")).version
  const zip = join(chrome, "release", `sayease-${version}.zip`)
  const token = await accessToken(creds)
  console.log("Uploading the package to the existing Chrome Web Store item...")
  const uploaded = await uploadPackage(creds, readFileSync(zip), token)
  const status = uploaded.uploadState === "IN_PROGRESS" ? await waitUntilUploaded(creds, token) : uploaded
  console.log(`Upload state: ${status.uploadState || "accepted"}`)
  const toml = readFileSync(join(server, "wrangler.toml"), "utf8")
  if (!checkoutReady(toml)) {
    console.log("Draft uploaded. Checkout links still contain REPLACE, so the script did not submit this version for review.")
    return
  }
  const published = await publishItem(creds, token)
  console.log(`Submitted for review: ${JSON.stringify(published).slice(0, 400)}`)
}
