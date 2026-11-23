import { spawn } from "node:child_process"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import puppeteer from "puppeteer"

const root = fileURLToPath(new URL("..", import.meta.url))
const port = 8767
const server = spawn(process.execPath, [join(root, "scripts", "serve-e2e.mjs")], { env: { ...process.env, PORT: String(port), WITH_API: "0" }, stdio: "ignore" })
await new Promise((resolve) => setTimeout(resolve, 800))
const browser = await puppeteer.launch({ headless: true, defaultViewport: { width: 1280, height: 800 } })

let failed = 1
try {
  const page = await browser.newPage()
  await page.goto(`http://127.0.0.1:${port}/?fake`)
  await page.waitForSelector("#run-checks:not([hidden])")
  await page.$eval("#run-checks", (button) => button.click())
  await page.waitForFunction(() => /passed, \d+ failed/.test(document.getElementById("log").textContent), { timeout: 60_000 })
  const log = await page.$eval("#log", (el) => el.textContent)
  console.log(log.replace(/\n\nReload the page before running again\.$/, ""))
  failed = Number(log.match(/(\d+) failed/)[1])
} finally {
  await browser.close()
  server.kill()
}
process.exit(failed ? 1 : 0)
