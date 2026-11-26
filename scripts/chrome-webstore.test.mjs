import test from "node:test"
import assert from "node:assert/strict"
import { checkoutReady, readStoreCredentials } from "./chrome-webstore.mjs"

test("checkout links with REPLACE are not ready to submit", () => {
  const toml = `
CHECKOUT_MONTHLY = "https://REPLACE.lemonsqueezy.com/buy/REPLACE-MONTHLY"
CHECKOUT_YEARLY = "https://example.lemonsqueezy.com/buy/year"
CHECKOUT_LIFETIME = "https://example.lemonsqueezy.com/buy/life"
`
  assert.equal(checkoutReady(toml), false)
})

test("three real checkout links are ready to submit", () => {
  const toml = `
CHECKOUT_MONTHLY = "https://pay.example/month"
CHECKOUT_YEARLY = "https://pay.example/year"
CHECKOUT_LIFETIME = "https://pay.example/life"
`
  assert.equal(checkoutReady(toml), true)
})

test("store credentials prefer the environment and ignore comments", () => {
  const { creds, missing } = readStoreCredentials(
    { CHROME_EXTENSION_ID: "from-env" },
    "# comment\nCHROME_EXTENSION_ID=from-file\nCHROME_WEBSTORE_CLIENT_ID=client\n",
  )
  assert.equal(creds.extensionId, "from-env")
  assert.equal(creds.clientId, "client")
  assert.deepEqual(missing, ["CHROME_WEBSTORE_CLIENT_SECRET", "CHROME_WEBSTORE_REFRESH_TOKEN", "CHROME_WEBSTORE_PUBLISHER_ID"])
})
