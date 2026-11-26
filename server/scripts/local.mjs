import { readFileSync } from "node:fs"
import { createServer } from "node:http"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { handle } from "../dist/app.js"
import { MemoryStore } from "../dist/memory-store.js"

const root = dirname(dirname(fileURLToPath(import.meta.url)))

function groqKey() {
  if (process.env.GROQ_API_KEY) return process.env.GROQ_API_KEY
  try {
    const line = readFileSync(join(root, "..", "chrome", ".env.local"), "utf8")
      .split(/\r?\n/)
      .find((entry) => entry.startsWith("GROQ_API_KEY="))
    return line ? line.slice("GROQ_API_KEY=".length).trim() : ""
  } catch {
    return ""
  }
}

export function startLocalServer({ port = Number(process.env.PORT) || 8787, freeSeconds = Number(process.env.FREE_SECONDS) || 1800 } = {}) {
  const store = new MemoryStore()
  const deps = {
    store,
    fetch: (input, init) => fetch(input, init),
    now: () => Date.now(),
    config: {
      groqApiKey: groqKey(),
      webhookSecret: process.env.LEMON_WEBHOOK_SECRET || "local-webhook-secret",
      ipSalt: "local",
      limits: { freeSeconds, freeIpDailySeconds: Number(process.env.FREE_IP_DAILY_SECONDS) || 3600, proDailySeconds: 10800 },
      lifetimeVariantId: "333",
      storeId: "",
      paddleWebhookSecret: process.env.PADDLE_WEBHOOK_SECRET || "local-paddle-secret",
      paddlePrices: { monthly: "pri_monthly", yearly: "pri_yearly", lifetime: "pri_lifetime" },
      paddleClientToken: "",
      paddleEnvironment: "",
    },
  }
  if (!deps.config.groqApiKey) console.warn("No GROQ_API_KEY: transcription will fail.")

  const server = createServer(async (incoming, outgoing) => {
    const chunks = []
    for await (const chunk of incoming) chunks.push(chunk)
    const body = chunks.length && incoming.method !== "GET" ? Buffer.concat(chunks) : undefined
    const request = new Request(`http://127.0.0.1:${port}${incoming.url}`, {
      method: incoming.method,
      headers: Object.entries(incoming.headers).flatMap(([name, value]) => (Array.isArray(value) ? value.map((item) => [name, item]) : value ? [[name, value]] : [])),
      body,
    })
    const response = await handle(request, deps)
    outgoing.writeHead(response.status, Object.fromEntries(response.headers))
    outgoing.end(Buffer.from(await response.arrayBuffer()))
  })
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve({ server, store, url: `http://127.0.0.1:${port}` })))
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { url } = await startLocalServer()
  console.log(`SayEase API (in-memory) on ${url}`)
}
