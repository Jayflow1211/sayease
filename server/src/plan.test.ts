import assert from "node:assert/strict"
import test from "node:test"
import { billedSeconds, gate, isPro, subscriptionUntil, utcDay, type Install } from "./plan.js"

const limits = { freeSeconds: 1800, freeIpDailySeconds: 3600, proDailySeconds: 10800 }
const now = Date.parse("2026-11-15T12:00:00Z")
const free: Install = {
  id: "a",
  usedSeconds: 0,
  plan: "free",
  proUntil: null,
  licenseKey: null,
  licenseInstance: null,
  subscriptionId: null,
  paddlePriceId: null,
  paddleTransactionId: null,
  paddleCustomerId: null,
  email: null,
}

test("free install with minutes left may record", () => {
  assert.deepEqual(gate(free, limits, { installToday: 0, ipToday: 0 }, now), { ok: true, pro: false })
})

test("free install with no minutes left gets the paywall", () => {
  const verdict = gate({ ...free, usedSeconds: 1800 }, limits, { installToday: 0, ipToday: 0 }, now)
  assert.deepEqual(verdict, { ok: false, status: 402, error: "quota_exhausted" })
})

test("free installs behind one IP share a daily cap", () => {
  const verdict = gate(free, limits, { installToday: 0, ipToday: 3600 }, now)
  assert.deepEqual(verdict, { ok: false, status: 429, error: "ip_limit" })
})

test("pro ignores the free quota but has a daily fair-use cap", () => {
  const pro: Install = { ...free, usedSeconds: 1800, plan: "pro", proUntil: null }
  assert.deepEqual(gate(pro, limits, { installToday: 0, ipToday: 99999 }, now), { ok: true, pro: true })
  assert.deepEqual(gate(pro, limits, { installToday: 10800, ipToday: 0 }, now), { ok: false, status: 429, error: "daily_limit" })
})

test("pro ends at proUntil, lifetime never ends", () => {
  assert.equal(isPro({ ...free, plan: "pro", proUntil: now + 1 }, now), true)
  assert.equal(isPro({ ...free, plan: "pro", proUntil: now }, now), false)
  assert.equal(isPro({ ...free, plan: "pro", proUntil: null }, now), true)
  assert.equal(isPro(free, now), false)
})

test("audio is billed in whole seconds, at least one", () => {
  assert.equal(billedSeconds(4.2), 5)
  assert.equal(billedSeconds(0), 1)
  assert.equal(billedSeconds(Number.NaN), 1)
})

test("subscription status maps to an end time", () => {
  const renews = "2026-12-15T12:00:00Z"
  const grace = 3 * 86_400_000
  assert.equal(subscriptionUntil({ status: "active", renews_at: renews }, now), Date.parse(renews) + grace)
  assert.equal(subscriptionUntil({ status: "past_due", renews_at: renews }, now), Date.parse(renews) + grace)
  assert.equal(subscriptionUntil({ status: "cancelled", ends_at: renews }, now), Date.parse(renews))
  assert.equal(subscriptionUntil({ status: "expired" }, now), now)
  assert.equal(subscriptionUntil({ status: "paused" }, now), now)
})

test("days are UTC", () => {
  assert.equal(utcDay(Date.parse("2026-11-15T23:59:59Z")), "2026-11-15")
})
