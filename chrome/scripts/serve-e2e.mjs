import { createServer } from "node:http"
import { readFile } from "node:fs/promises"
import { extname, join, normalize } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("..", import.meta.url))
const port = Number(process.env.PORT ?? 8765)
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
}

createServer(async (request, response) => {
  const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname
  const file = path === "/" ? "e2e/index.html" : normalize(decodeURIComponent(path.slice(1)))
  if (!/^(e2e|dist)[\\/][^\\/]+$/.test(file)) {
    response.writeHead(404).end()
    return
  }
  try {
    const body = await readFile(join(root, file))
    response.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" }).end(body)
  } catch {
    response.writeHead(404).end()
  }
}).listen(port, "127.0.0.1", () => {
  console.log(`SayEase test page: http://127.0.0.1:${port}/`)
})

if (process.env.WITH_API !== "0") {
  const { startLocalServer } = await import("../../server/scripts/local.mjs")
  const { url } = await startLocalServer({ port: Number(process.env.API_PORT ?? 8787) })
  console.log(`SayEase API (in-memory): ${url}`)
}
