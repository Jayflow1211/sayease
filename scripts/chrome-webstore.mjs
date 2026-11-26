import { readFileSync } from "node:fs"

const TOKEN_URL = "https://oauth2.googleapis.com/token"
const API = "https://chromewebstore.googleapis.com"

export function checkoutReady(toml) {
  const lines = toml.split(/\r?\n/).filter((line) => /^\s*CHECKOUT_/.test(line))
  return lines.length >= 3 && lines.every((line) => !/REPLACE/i.test(line))
}

export function readStoreCredentials(env, fileText = "") {
  const fromFile = {}
  for (const line of fileText.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith("#")) continue
    const splitAt = trimmed.indexOf("=")
    if (splitAt === -1) continue
    fromFile[trimmed.slice(0, splitAt)] = trimmed.slice(splitAt + 1).trim()
  }
  const get = (key) => (env[key] || fromFile[key] || "").trim()
  const fields = [
    ["clientId", "CHROME_WEBSTORE_CLIENT_ID"],
    ["clientSecret", "CHROME_WEBSTORE_CLIENT_SECRET"],
    ["refreshToken", "CHROME_WEBSTORE_REFRESH_TOKEN"],
    ["publisherId", "CHROME_WEBSTORE_PUBLISHER_ID"],
    ["extensionId", "CHROME_EXTENSION_ID"],
  ]
  const creds = Object.fromEntries(fields.map(([name, key]) => [name, get(key)]))
  const missing = fields.filter(([name]) => !creds[name]).map(([, key]) => key)
  return { creds, missing }
}

export async function accessToken(creds, fetchImpl = fetch) {
  const body = new URLSearchParams({
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
    refresh_token: creds.refreshToken,
    grant_type: "refresh_token",
  })
  const response = await fetchImpl(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  })
  const json = await response.json().catch(() => ({}))
  if (!response.ok || typeof json.access_token !== "string") {
    throw new Error(json.error_description || json.error || `token refresh failed (${response.status})`)
  }
  return json.access_token
}

function itemUrl(creds, method) {
  return `${API}${method === "upload" ? "/upload" : ""}/v2/publishers/${creds.publisherId}/items/${creds.extensionId}:${method}`
}

async function readJson(response) {
  const text = await response.text()
  try {
    return { ok: response.ok, status: response.status, body: JSON.parse(text) }
  } catch {
    return { ok: response.ok, status: response.status, body: { raw: text.slice(0, 400) } }
  }
}

export async function uploadPackage(creds, zipBytes, token, fetchImpl = fetch) {
  const response = await fetchImpl(itemUrl(creds, "upload"), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: zipBytes,
  })
  const result = await readJson(response)
  if (!result.ok) throw new Error(`upload failed (${result.status}): ${summarize(result.body)}`)
  return result.body
}

export async function fetchItemStatus(creds, token, fetchImpl = fetch) {
  const response = await fetchImpl(itemUrl(creds, "fetchStatus"), {
    headers: { Authorization: `Bearer ${token}` },
  })
  const result = await readJson(response)
  if (!result.ok) throw new Error(`status failed (${result.status}): ${summarize(result.body)}`)
  return result.body
}

export async function publishItem(creds, token, fetchImpl = fetch) {
  const response = await fetchImpl(itemUrl(creds, "publish"), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Length": "0" },
  })
  const result = await readJson(response)
  if (!result.ok) throw new Error(`publish failed (${result.status}): ${summarize(result.body)}`)
  return result.body
}

export async function waitUntilUploaded(creds, token, fetchImpl = fetch, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))) {
  let status = await fetchItemStatus(creds, token, fetchImpl)
  for (let attempt = 0; attempt < 12 && status.uploadState === "IN_PROGRESS"; attempt += 1) {
    await sleep(5000)
    status = await fetchItemStatus(creds, token, fetchImpl)
  }
  if (status.uploadState === "FAILED" || status.uploadState === "IN_PROGRESS") {
    throw new Error(`upload did not succeed: ${summarize(status)}`)
  }
  return status
}

function summarize(body) {
  const text = JSON.stringify(body)
  return text.length > 500 ? `${text.slice(0, 500)}…` : text
}

export function loadCredentialFile(path) {
  try {
    return readFileSync(path, "utf8")
  } catch {
    return ""
  }
}
