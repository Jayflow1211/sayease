import test from "node:test"
import assert from "node:assert/strict"
import { clearPaddleIpCacheForTests, ipMatchesCidr, isPaddleWebhookIp } from "./paddle-ip.js"

test("ipMatchesCidr accepts Paddle /32 sources", () => {
  assert.equal(ipMatchesCidr("34.237.3.244", "34.237.3.244/32"), true)
  assert.equal(ipMatchesCidr("34.237.3.245", "34.237.3.244/32"), false)
})

test("isPaddleWebhookIp loads CIDRs from the Paddle IPS endpoint", async () => {
  clearPaddleIpCacheForTests()
  const allowed = await isPaddleWebhookIp(
    "52.11.166.252",
    async (input) => {
      assert.equal(String(input), "https://api.paddle.com/ips")
      return Response.json({
        data: { ipv4_cidrs: ["52.11.166.252/32", "34.237.3.244/32"] },
      })
    },
    1,
  )
  assert.equal(allowed, true)
  const denied = await isPaddleWebhookIp("203.0.113.1", fetch, 1)
  assert.equal(denied, false)
})