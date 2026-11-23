import { cpSync, readFileSync, writeFileSync } from "node:fs"

const env = process.env.SAYEASE_ENV === "release" ? "release" : "dev"
const config = JSON.parse(readFileSync(new URL(`../config.${env}.json`, import.meta.url), "utf8"))
const api = String(process.env.SAYEASE_API || config.api).replace(/\/+$/, "")

const dist = new URL("../dist/", import.meta.url)
cpSync(new URL("../static/", import.meta.url), dist, { recursive: true })

const field = readFileSync(new URL("field.js", dist), "utf8").replace(/^export /gm, "")
const content = readFileSync(new URL("content.js", dist), "utf8").replace(
  /^import \{[^}]+\} from "\.\/field\.js";\r?\n/,
  "",
)
writeFileSync(new URL("content.js", dist), `${field}\n${content}`)

const configJs = readFileSync(new URL("config.js", dist), "utf8")
  .replace("__SAYEASE_API__", api)
  .replace("__SAYEASE_CONTACT__", config.contact)
  .replace("__SAYEASE_PRIVACY__", config.privacy)
writeFileSync(new URL("config.js", dist), configJs)

const manifest = JSON.parse(readFileSync(new URL("manifest.json", dist), "utf8"))
manifest.host_permissions = [`${api}/*`]
writeFileSync(new URL("manifest.json", dist), `${JSON.stringify(manifest, null, 2)}\n`)
console.log(`Built for ${env}: ${api}`)
