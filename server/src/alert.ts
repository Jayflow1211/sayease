const ALERT_TIMEOUT_MS = 3_000
const COOLDOWN_MS = 60_000

const lastSent = new Map<string, number>()

export type AlertEvent = {
  key: string
  title: string
  detail: string
  now: number
}

export function formatAlertPayload(url: string, event: AlertEvent): Record<string, unknown> {
  const iso = new Date(event.now).toISOString()
  const text = `[SayEase Alert] ${event.title}\n${event.detail}\nTime: ${iso}`
  let host = ""
  try {
    host = new URL(url).hostname.toLowerCase()
  } catch {
    host = ""
  }
  if (host.includes("feishu.cn") || host.includes("larksuite.com")) {
    return { msg_type: "text", content: { text } }
  }
  if (host.includes("discord.com") || host.includes("discordapp.com")) {
    return { content: text }
  }
  if (host.includes("hooks.slack.com")) {
    return { text }
  }
  return { text, content: text, title: event.title, detail: event.detail, timestamp: iso }
}

export const OPS_ALERT_FROM = "alerts@sayease.work"

export type OpsEmail = {
  send(message: {
    to: string
    from: string
    subject: string
    text: string
  }): Promise<{ messageId: string }>
}

export async function sendOpsEmail(
  email: OpsEmail | undefined,
  to: string | undefined,
  event: AlertEvent,
): Promise<boolean> {
  const recipient = to?.trim()
  if (!email || !recipient) return false
  const cooldownKey = `email:${event.key}`
  const prev = lastSent.get(cooldownKey)
  if (prev !== undefined && event.now - prev < COOLDOWN_MS) return false
  lastSent.set(cooldownKey, event.now)
  const iso = new Date(event.now).toISOString()
  try {
    await email.send({
      to: recipient,
      from: OPS_ALERT_FROM,
      subject: `[SayEase] ${event.title}`,
      text: `${event.title}\n${event.detail}\nTime: ${iso}`,
    })
    return true
  } catch {
    return false
  }
}

export async function sendAlert(
  url: string | undefined,
  event: AlertEvent,
  fetchImpl: typeof fetch,
): Promise<boolean> {
  const target = url?.trim()
  if (!target) return false
  const prev = lastSent.get(event.key)
  if (prev !== undefined && event.now - prev < COOLDOWN_MS) return false
  lastSent.set(event.key, event.now)
  try {
    const response = await fetchImpl(target, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(formatAlertPayload(target, event)),
      signal: AbortSignal.timeout(ALERT_TIMEOUT_MS),
    })
    return response.ok
  } catch {
    return false
  }
}

export function clearAlertCooldownForTests(): void {
  lastSent.clear()
}
