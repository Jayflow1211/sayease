import { spawn, execFileSync } from "node:child_process"
import { createHmac } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import puppeteer from "puppeteer"
import { startLocalServer } from "../../server/scripts/local.mjs"

const root = fileURLToPath(new URL("..", import.meta.url))
const dist = join(root, "dist")
const shots = join(root, "store")
const port = 8766
const base = `http://127.0.0.1:${port}`
const SPEECH = "Please tell Doctor Okafor the appointment is Thursday at ten fifteen."
const results = []
let sw

requireGroqKey()
const speechFile = makeSpeech()
writeFileSync(join(dist, "store-shot.html"), STORE_SHOT_HTML())
writeFileSync(join(dist, "store-shot.js"), 'document.getElementById("page").src = new URLSearchParams(location.search).get("demo")\n')
const api = await startLocalServer({ port: 8787 })
const server = spawn(process.execPath, [join(root, "scripts", "serve-e2e.mjs")], { env: { ...process.env, PORT: String(port), WITH_API: "0" }, stdio: "ignore" })
await sleep(800)

const browser = await puppeteer.launch({
  headless: process.env.HEADFUL ? false : true,
  pipe: true,
  enableExtensions: [dist],
  defaultViewport: { width: 1280, height: 800 },
  args: [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    `--use-file-for-fake-audio-capture=${speechFile}`,
    "--window-size=1280,900",
  ],
})

try {
  const welcomeTab = browser.waitForTarget((target) => target.url().includes("/options.html?welcome"), { timeout: 10_000 }).then((t) => t, () => null)
  const worker = await browser.waitForTarget((target) => target.type() === "service_worker" && target.url().endsWith("/sw.js"), { timeout: 10_000 })
  const extensionId = new URL(worker.url()).host
  check("extension loads and its service worker starts", Boolean(extensionId), extensionId)
  sw = () => worker.worker()
  const swLogs = []
  ;(await sw()).on("console", (message) => swLogs.push(message.text()))
  const local = (key) => sw().then((w) => w.evaluate((name) => chrome.storage.local.get(name).then((s) => s[name]), key))

  const welcome = await welcomeTab
  check("installing opens the microphone setup page with a welcome", Boolean(welcome))
  const options = welcome ? await welcome.asPage() : await browser.newPage()
  if (!welcome) await options.goto(`chrome-extension://${extensionId}/options.html?welcome`)
  check("the welcome mentions 30 free minutes and no sign-up", /30 free minutes, no sign-up/.test(await text(options, "#welcome")))
  await options.click("#mic")
  await waitFor(async () => (await text(options, "#mic-status")) === "Microphone allowed.", 5_000)
  check("microphone setup gets permission", (await text(options, "#mic-status")) === "Microphone allowed.")
  check("there is no API key field any more", (await options.$("#key")) === null)
  await options.close()

  const installId = await local("installId")
  check("a random install id is created on install", /^[0-9a-f-]{36}$/.test(installId ?? ""), installId)

  const page = await browser.newPage()
  await page.goto(`${base}/?extension`)
  await page.bringToFront()
  await sleep(600)
  check("widget shows a dot on an autofocused field", (await widget(page)).dot)

  const tabCount = () => sw().then((w) => w.evaluate(() => chrome.tabs.query({}).then((tabs) => tabs.length)))
  const tabsBefore = await tabCount()
  const spot = await controlCenter(page, "dot")
  if (spot) await page.mouse.move(spot.x, spot.y, { steps: 4 })
  const panelTarget = browser.waitForTarget((target) => target.url().includes("/sidepanel.html"), { timeout: 15_000 }).then((t) => t, () => null)
  const gear = await waitForGear(page)
  if (gear) await page.mouse.click(gear.x, gear.y)
  let target = await panelTarget
  await sleep(300)
  const tabsAfter = await tabCount()
  check("the gear opens SayEase in the browser's side panel, not a new tab", Boolean(target) && tabsAfter === tabsBefore, `${tabsBefore} tabs before, ${tabsAfter} after gear=${gear ? "ready" : "missing"} ${swLogs.join(" / ")}`)
  if (!target) {
    const opened = browser.waitForTarget((t) => t.url().includes("/sidepanel.html"), { timeout: 10_000 }).then((t) => t, () => null)
    await sw().evaluate(async () => {
      const windowId = (await chrome.windows.getCurrent()).id
      try {
        await chrome.sidePanel.open({ windowId })
      } catch {
        await chrome.tabs.create({ url: chrome.runtime.getURL("sidepanel.html") })
      }
    })
    target = await opened
  }
  if (!target) throw new Error("side panel did not open")
  const panel = await target.asPage()
  await panel.setViewport({ width: 360, height: 800 })
  await waitFor(async () => !(await hidden(panel, "#plan-free")), 10_000)
  check("the side panel shows 30 of 30 free minutes", (await text(panel, "#minutes-left")) === "30 of 30 min left", await text(panel, "#minutes-left"))
  check("the side panel shows this site with the switch on", /127\.0\.0\.1/.test(await text(panel, "#site-name")) && (await panel.$eval("#site-toggle", (el) => el.checked && !el.disabled)))
  check("the side panel says Share feedback!", (await text(panel, ".feedback h2")) === "Share feedback!")
  check("the server has the install", api.store.installs.has(installId))

  await page.bringToFront()
  const first = await dictate(page, "#search", 5_000)
  check("hover opens the widget", first.opened)
  check("tap starts recording (red)", first.recording)
  check("tap again shows the transcribing ring around the mic", first.transcribing)
  check("real speech is transcribed through the SayEase server and written into the field", /thursday/i.test(first.value), first.value)
  check("the field keeps focus and the caret is at the end", first.focusKept && first.caretAtEnd)
  check("the page receives an input event", (await page.evaluate(() => window.__inputs.join(","))).includes("search:insertText"))
  check("widget returns to the white mic after writing", first.after === "open", first.after)
  const used = api.store.installs.get(installId)?.usedSeconds ?? 0
  check("the server bills the recording against the free minutes", used > 0 && used < 60, `${used} s`)
  await waitFor(async () => (await panel.$eval("#transcript", (el) => el.value)).length > 0, 5_000)
  check("the side panel shows the latest transcript", /thursday/i.test(await panel.$eval("#transcript", (el) => el.value)))
  check("the side panel's minutes go down", (await text(panel, "#minutes-left")) !== "30 of 30 min left", await text(panel, "#minutes-left"))

  const second = await dictate(page, "#search", 5_000)
  check("second dictation appends after a space", second.value.startsWith(first.value + " ") && second.value.length > first.value.length + 5, second.value)

  await panel.click(".switch input")
  await sleep(400)
  check("switching SayEase off for the site hides the widget", (await local("disabledSites"))?.includes("127.0.0.1") && !(await widget(page)).dot && !(await widget(page)).open)
  await panel.click(".switch input")
  await page.bringToFront()
  await page.click("#notes")
  check("switching it back on brings the dot back", await waitFor(async () => (await widget(page)).dot, 3_000))

  await panel.click("#record")
  await sleep(400)
  check("Start Recording in the side panel starts recording", (await text(panel, "#record-label")) === "Stop Recording")
  await sleep(5_000)
  await panel.click("#record")
  await waitFor(async () => (await text(panel, "#record-label")) === "Start Recording", 25_000)
  check("Stop Recording puts the transcript in the side panel box", /thursday/i.test(await panel.$eval("#transcript", (el) => el.value)))
  await panel.screenshot({ path: join(shots, "panel-free.png") })

  api.store.installs.get(installId).usedSeconds = 1795
  const beforeNotes = await page.$eval("#notes", (el) => el.value)
  await page.bringToFront()
  await page.evaluate(() => { const notes = document.getElementById("notes"); notes.focus(); notes.setSelectionRange(notes.value.length, notes.value.length) })
  const last = await dictate(page, "#notes", 5_000)
  check("the last recording may run past the free minutes and is still written", /thursday/i.test(last.value) && last.value !== beforeNotes)
  await waitFor(async () => !(await hidden(panel, "#plan-paywall")), 5_000)
  check("when the free minutes run out the side panel shows the paywall", !(await hidden(panel, "#plan-paywall")))
  check("the paywall offers Upgrade and no inline checkout buttons", !(await hidden(panel, "#upgrade")) && (await panel.$$(".plan-option")).length === 0)
  check("the side panel shows the dictation shortcut card", !(await hidden(panel, "#shortcut-key")))
  await panel.screenshot({ path: join(shots, "panel-paywall.png") })

  const afterLast = await page.$eval("#notes", (el) => el.value)
  await page.bringToFront()
  const blocked = await dictate(page, "#notes", 1_000, false)
  check("with no minutes left the mic does not record or write", !blocked.recordingAfterStart && blocked.value === afterLast, `recording=${blocked.recordingAfterStart}`)

  const pricingTarget = browser.waitForTarget((target) => target.url().includes("/pricing.html"), { timeout: 10_000 }).then((target) => target, () => null)
  await panel.click("#upgrade")
  const pricing = await pricingTarget
  const pricingPage = pricing ? await pricing.asPage() : null
  if (pricingPage) await pricingPage.waitForSelector(".price", { timeout: 5_000 })
  const prices = pricingPage ? await pricingPage.$$eval(".price", (els) => els.map((el) => el.textContent?.trim())) : []
  check("Upgrade opens the pricing page for this install", pricingPage !== null && new URL(pricingPage.url()).searchParams.get("install_id") === installId, pricing?.url())
  check("the pricing page offers $8.49, $6.83 and $260", prices.join("|") === "$8.49|$6.83|$260.00", prices.join("|"))
  if (pricingPage) await pricingPage.close()

  const hook = await signedPaddleWebhook(api.url, {
    event_type: "transaction.completed",
    data: {
      id: "txn_e2e",
      subscription_id: "sub_e2e",
      custom_data: { install_id: installId },
      billing_period: { ends_at: new Date(Date.now() + 30 * 86_400_000).toISOString() },
      items: [{ price: { id: "pri_yearly" } }],
    },
  })
  check("the payment webhook is accepted", hook === 200, String(hook))
  await waitFor(async () => !(await hidden(panel, "#plan-pro")), 15_000)
  check("after paying, the side panel switches to SayEase Pro without a reload", !(await hidden(panel, "#plan-pro")), await text(panel, "#pro-meta"))
  await panel.screenshot({ path: join(shots, "panel-pro.png") })

  await page.bringToFront()
  const pro = await dictate(page, "#notes", 5_000)
  check("Pro can dictate again", pro.value.length > afterLast.length)

  await panel.click("#menu-button")
  check("the ••• menu lists microphone, keyboard shortcut and privacy", (await panel.$$eval("#menu button", (els) => els.map((el) => el.textContent).join("|"))) === "Microphone settings|Keyboard shortcut|Privacy policy")
  await panel.keyboard.press("Escape")

  await captureStoreShots(extensionId)
  check("store screenshots captured", existsSync(join(shots, "screenshot-4-panel.png")))
} catch (error) {
  check("run finished without an exception", false, error instanceof Error ? error.stack : String(error))
} finally {
  await browser.close()
  server.kill()
  api.server.close()
}

const failed = results.filter((line) => line.startsWith("FAIL")).length
console.log(results.join("\n"))
console.log(`\n${results.length - failed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)

async function captureStoreShots(extensionId) {
  const demo = await browser.newPage()
  await demo.goto(`${base}/e2e/demo.html`)
  await demo.bringToFront()
  await demo.click("#message")
  await demo.keyboard.press("End")
  await demo.keyboard.press("Enter")
  await sleep(300)
  const spot = await micSpot(demo, "#message")
  await demo.mouse.move(spot.x, spot.y)
  await sleep(500)
  await demo.screenshot({ path: join(shots, "screenshot-1-open.png") })
  await demo.mouse.click(spot.x, spot.y)
  await sleep(1_500)
  await demo.screenshot({ path: join(shots, "screenshot-2-recording.png") })
  await sleep(3_500)
  await demo.mouse.click(spot.x, spot.y)
  await waitFor(async () => /thursday/i.test(await demo.$eval("#message", (el) => el.value)), 20_000)
  await sleep(400)
  await demo.screenshot({ path: join(shots, "screenshot-3-written.png") })
  await demo.close()

  const shot = await browser.newPage()
  await shot.goto(`chrome-extension://${extensionId}/store-shot.html?demo=${encodeURIComponent(`${base}/e2e/demo.html`)}`)
  await sleep(1_500)
  await sw().then((w) => w.evaluate(() => chrome.storage.local.set({
    status: {
      plan: "free", lifetime: false, proUntil: null, freeSeconds: 1800, usedSeconds: 240, remainingSeconds: 1560,
      plans: [],
    },
  })))
  const frame = shot.frames().find((f) => f.url().includes("sidepanel.html"))
  await frame.evaluate(() => {
    document.getElementById("site-name").textContent = "Mail.example.com"
    document.getElementById("site-name").classList.remove("unavailable")
    const toggle = document.getElementById("site-toggle")
    toggle.disabled = false
    toggle.checked = true
    document.getElementById("transcript").value = "Please tell Doctor Okafor the appointment is Thursday at ten fifteen."
  })
  await sleep(300)
  await shot.screenshot({ path: join(shots, "screenshot-4-panel.png") })
  await shot.close()
}

async function dictate(page, selector, speakMs, expectText = true) {
  const field = await page.$(selector)
  const before = await field.evaluate((el) => el.value)
  const spot = await micSpot(page, selector)
  await page.mouse.move(spot.x - 60, spot.y)
  await sleep(100)
  await page.mouse.move(spot.x, spot.y, { steps: 4 })
  await sleep(450)
  const opened = (await widget(page)).open
  await page.mouse.click(spot.x, spot.y)
  await sleep(400)
  const recording = (await widget(page)).recording
  await sleep(speakMs)
  const recordingAfterStart = (await widget(page)).recording
  if (recordingAfterStart) await page.mouse.click(spot.x, spot.y)
  await sleep(60)
  const transcribing = (await widget(page)).transcribing
  if (expectText) await waitFor(async () => (await field.evaluate((el) => el.value)) !== before, 25_000)
  else await waitFor(async () => !(await widget(page)).transcribing, 25_000)
  await sleep(200)
  const state = await widget(page)
  const info = await field.evaluate((el) => ({
    value: el.value,
    focusKept: document.activeElement === el,
    caretAtEnd: el.selectionStart === el.value.length,
  }))
  return { opened, recording, recordingAfterStart, transcribing, after: state.open ? "open" : state.dot ? "dot" : "other", ...info }
}

async function waitForGear(page) {
  const end = Date.now() + 8_000
  while (Date.now() < end) {
    const gear = await controlCenter(page, "gear")
    if (gear?.ready) return gear
    await sleep(200)
  }
  return null
}

function findNode(node, id) {
  const attrs = node.attributes ?? []
  const index = attrs.indexOf("id")
  if (index !== -1 && attrs[index + 1] === id) return node
  for (const child of [...(node.children ?? []), ...(node.shadowRoots ?? [])]) {
    const found = findNode(child, id)
    if (found) return found
  }
  return null
}

async function controlCenter(page, id) {
  const session = await page.createCDPSession()
  const { root } = await session.send("DOM.getDocument", { depth: -1, pierce: true })
  const node = findNode(root, id)
  if (!node?.nodeId) {
    await session.detach()
    return null
  }
  const { model } = await session.send("DOM.getBoxModel", { nodeId: node.nodeId })
  await session.detach()
  const attrs = node.attributes ?? []
  const classIndex = attrs.indexOf("class")
  const quad = model.border
  return {
    x: (quad[0] + quad[2]) / 2,
    y: (quad[1] + quad[5]) / 2,
    ready: classIndex !== -1 && attrs[classIndex + 1].split(/\s+/).includes("ready"),
  }
}

async function micSpot(page, selector) {
  return page.$eval(selector, (el) => {
    const rect = el.getBoundingClientRect()
    const style = getComputedStyle(el)
    const line = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2
    const center = el instanceof HTMLInputElement ? rect.top + rect.height / 2 : rect.top + parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop) + line / 2
    return { x: Math.max(4, rect.left - 8 - 42) + 21, y: center }
  })
}

async function widget(page) {
  const session = await page.createCDPSession()
  const { root: doc } = await session.send("DOM.getDocument", { depth: -1, pierce: true })
  await session.detach()
  const classes = {}
  const walk = (node) => {
    const attrs = node.attributes ?? []
    const id = attrs[attrs.indexOf("id") + 1]
    if (attrs.includes("id") && ["dot", "cluster", "mic"].includes(id)) classes[id] = attrs.includes("class") ? attrs[attrs.indexOf("class") + 1] : ""
    for (const child of [...(node.children ?? []), ...(node.shadowRoots ?? [])]) walk(child)
  }
  walk(doc)
  const has = (id, name) => (classes[id] ?? "").split(/\s+/).includes(name)
  return {
    dot: has("dot", "show"),
    open: has("cluster", "show") && !has("mic", "recording") && !has("mic", "transcribing"),
    recording: has("mic", "recording"),
    transcribing: has("mic", "transcribing"),
  }
}

async function signedPaddleWebhook(apiUrl, payload) {
  const body = JSON.stringify(payload)
  const timestamp = Math.floor(Date.now() / 1000)
  const signature = createHmac("sha256", "local-paddle-secret").update(`${timestamp}:${body}`).digest("hex")
  const response = await fetch(`${apiUrl}/v1/webhooks/paddle`, { method: "POST", body, headers: { "Paddle-Signature": `ts=${timestamp};h1=${signature}`, "Content-Type": "application/json" } })
  return response.status
}

function requireGroqKey() {
  const file = join(root, ".env.local")
  const inFile = existsSync(file) && /^GROQ_API_KEY=\S+/m.test(readFileSync(file, "utf8"))
  if (!process.env.GROQ_API_KEY && !inFile) throw new Error("Put GROQ_API_KEY=gsk_... in chrome/.env.local or the environment")
}

function makeSpeech() {
  const dir = join(tmpdir(), "sayease-e2e")
  mkdirSync(dir, { recursive: true })
  const file = join(dir, "speech.wav")
  if (existsSync(file)) return file
  const script = [
    "Add-Type -AssemblyName System.Speech",
    "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer",
    "$f = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo 16000, ([System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen), ([System.Speech.AudioFormat.AudioChannel]::Mono)",
    `$s.SetOutputToWaveFile('${file}', $f)`,
    "$p = New-Object System.Speech.Synthesis.PromptBuilder",
    `$p.AppendText('${SPEECH}')`,
    "$p.AppendBreak([TimeSpan]::FromMilliseconds(1200))",
    "$s.Speak($p)",
    "$s.Dispose()",
  ].join("; ")
  execFileSync("powershell", ["-NoProfile", "-Command", script])
  return file
}

function STORE_SHOT_HTML() {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;height:100%;overflow:hidden;background:#dfe3e8}
  .wrap{display:flex;height:800px;width:1280px}
  #page{flex:1;border:0;height:100%}
  .side{width:380px;border-left:1px solid #d0d4d9;display:flex;flex-direction:column;background:#fff}
  .side-bar{height:36px;display:flex;align-items:center;padding:0 12px;font:13px system-ui;color:#444;border-bottom:1px solid #e6e6e6}
  #panel{flex:1;border:0;width:100%}
  </style></head><body><div class="wrap"><iframe id="page"></iframe><div class="side"><div class="side-bar">SayEase</div><iframe id="panel" src="sidepanel.html"></iframe></div></div>
  <script src="store-shot.js"></script></body></html>`
}

function check(name, ok, detail = "") {
  results.push(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`)
}

async function text(page, selector) {
  return page.$eval(selector, (el) => el.textContent ?? "")
}

async function hidden(page, selector) {
  return page.$eval(selector, (el) => el.hidden)
}

async function waitFor(condition, timeout) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    if (await condition().catch(() => false)) return true
    await sleep(200)
  }
  return false
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
