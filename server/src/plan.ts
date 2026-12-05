export type Install = {
  id: string
  usedSeconds: number
  plan: "free" | "pro"
  proUntil: number | null
  subscriptionId: string | null
  paddlePriceId: string | null
  paddleTransactionId: string | null
  paddleCustomerId: string | null
  email: string | null
}

export type Limits = {
  freeSeconds: number
  freeIpDailySeconds: number
  proDailySeconds: number
}

export type Gate =
  | { ok: true; pro: boolean }
  | { ok: false; status: 402 | 429; error: "quota_exhausted" | "ip_limit" | "daily_limit" }

export function isPro(install: Install, now: number): boolean {
  return install.plan === "pro" && (install.proUntil === null || install.proUntil > now)
}

export function remainingFreeSeconds(install: Install, limits: Limits): number {
  return Math.max(0, limits.freeSeconds - install.usedSeconds)
}

export function gate(install: Install, limits: Limits, usage: { installToday: number; ipToday: number }, now: number): Gate {
  if (isPro(install, now)) {
    if (usage.installToday >= limits.proDailySeconds) return { ok: false, status: 429, error: "daily_limit" }
    return { ok: true, pro: true }
  }
  if (remainingFreeSeconds(install, limits) <= 0) return { ok: false, status: 402, error: "quota_exhausted" }
  if (usage.ipToday >= limits.freeIpDailySeconds) return { ok: false, status: 429, error: "ip_limit" }
  return { ok: true, pro: false }
}

export function billedSeconds(duration: number): number {
  return Number.isFinite(duration) && duration > 0 ? Math.ceil(duration) : 1
}

export function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10)
}
