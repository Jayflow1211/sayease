import assert from "node:assert/strict"
import { createHmac } from "node:crypto"
import test from "node:test"
import { activateLicense, verifySignature } from "./lemon.js"

test("accepts the HMAC-SHA256 hex signature of the raw body", async () => {
  const body = '{"meta":{"event_name":"order_created"}}'
  const signature = createHmac("sha256", "secret").update(body).digest("hex")
  assert.equal(await verifySignature(body, signature, "secret"), true)
  assert.equal(await verifySignature(body + " ", signature, "secret"), false)
  assert.equal(await verifySignature(body, signature, "other"), false)
  assert.equal(await verifySignature(body, null, "secret"), false)
})

test("activation reads instance, variant and store", async () => {
  let sent = ""
  const fake = (async (_url: string, init: RequestInit) => {
    sent = String(init.body)
    return Response.json({
      activated: true,
      error: null,
      license_key: { status: "active", expires_at: null },
      instance: { id: "inst-1" },
      meta: { store_id: 11, variant_id: 22 },
    })
  }) as typeof fetch
  const result = await activateLicense("KEY-1", "install-1", fake)
  assert.deepEqual(result, { ok: true, instanceId: "inst-1", variantId: "22", storeId: "11", expiresAt: null })
  assert.match(sent, /license_key=KEY-1/)
  assert.match(sent, /instance_name=install-1/)
})

test("activation passes Lemon Squeezy's error through", async () => {
  const fake = (async () => Response.json({ activated: false, error: "This license key has reached the activation limit." }, { status: 400 })) as typeof fetch
  const result = await activateLicense("KEY-1", "install-1", fake)
  assert.equal(result.ok, false)
  assert.equal(result.error, "This license key has reached the activation limit.")
})
