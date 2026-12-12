import assert from "node:assert/strict"
import test from "node:test"
import { clearAlertCooldownForTests, formatAlertPayload, OPS_ALERT_FROM, sendAlert, sendOpsEmail } from "./alert.js"

const NOW = Date.parse("2026-12-02T05:00:00Z")

test("formatAlertPayload adapts to Feishu, Discord, Slack, and generic webhooks", () => {
  const event = { key: "k", title: "Checkout failed", detail: "Paddle 401", now: NOW }
  const feishu = formatAlertPayload("https://open.feishu.cn/open-apis/bot/v2/hook/abc", event) as {
    msg_type?: string
    content?: { text?: string }
  }
  assert.equal(feishu.msg_type, "text")
  assert.match(feishu.content?.text ?? "", /Checkout failed/)

  const discord = formatAlertPayload("https://discord.com/api/webhooks/1/2", event) as { content?: string }
  assert.match(discord.content ?? "", /Paddle 401/)

  const slack = formatAlertPayload("https://hooks.slack.com/services/T/B/X", event) as { text?: string }
  assert.match(slack.text ?? "", /SayEase Alert/)

  const generic = formatAlertPayload("https://example.com/hook", event) as { title?: string; detail?: string }
  assert.equal(generic.title, "Checkout failed")
  assert.equal(generic.detail, "Paddle 401")
})

test("sendAlert throttles duplicate keys within cooldown and swallows network errors", async () => {
  clearAlertCooldownForTests()
  let count = 0
  const okFetch = (async () => {
    count++
    return new Response("ok", { status: 200 })
  }) as typeof fetch

  assert.equal(await sendAlert(undefined, { key: "x", title: "T", detail: "D", now: NOW }, okFetch), false)
  assert.equal(await sendAlert("https://hooks.slack.com/services/a/b/c", { key: "x", title: "T", detail: "D", now: NOW }, okFetch), true)
  assert.equal(await sendAlert("https://hooks.slack.com/services/a/b/c", { key: "x", title: "T", detail: "D", now: NOW + 10_000 }, okFetch), false)
  assert.equal(await sendAlert("https://hooks.slack.com/services/a/b/c", { key: "x", title: "T", detail: "D", now: NOW + 61_000 }, okFetch), true)
  assert.equal(count, 2)

  const failFetch = (async () => {
    throw new Error("network down")
  }) as typeof fetch
  assert.equal(await sendAlert("https://example.com/hook", { key: "y", title: "T", detail: "D", now: NOW }, failFetch), false)
})

test("sendOpsEmail sends one plain-text message and throttles the same key", async () => {
  clearAlertCooldownForTests()
  const sent: Array<{ to: string; from: string; subject: string; text: string }> = []
  const email = {
    async send(message: { to: string; from: string; subject: string; text: string }) {
      sent.push(message)
      return { messageId: "msg_1" }
    },
  }
  const event = { key: "transcribe:429", title: "Transcription failed", detail: "Error: 429", now: NOW }
  assert.equal(await sendOpsEmail(undefined, "ops@example.com", event), false)
  assert.equal(await sendOpsEmail(email, "  ops@example.com  ", event), true)
  assert.equal(await sendOpsEmail(email, "ops@example.com", { ...event, now: NOW + 10_000 }), false)
  assert.equal(sent.length, 1)
  assert.equal(sent[0].to, "ops@example.com")
  assert.equal(sent[0].from, OPS_ALERT_FROM)
  assert.match(sent[0].subject, /Transcription failed/)
  assert.match(sent[0].text, /429/)
})
