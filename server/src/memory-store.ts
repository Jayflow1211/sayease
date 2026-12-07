import type { Install } from "./plan.js"
import type { CheckoutEvent, ProFields, Store, WaitlistEntry } from "./store.js"

export class MemoryStore implements Store {
  readonly installs = new Map<string, Install>()
  readonly daily = new Map<string, number>()
  readonly checkouts: CheckoutEvent[] = []
  readonly waitlist = new Map<string, WaitlistEntry>()

  async getInstall(id: string): Promise<Install | null> {
    const install = this.installs.get(id)
    return install ? { ...install } : null
  }

  async createInstall(id: string): Promise<Install> {
    if (!this.installs.has(id)) {
      this.installs.set(id, {
        id,
        usedSeconds: 0,
        plan: "free",
        proUntil: null,
        subscriptionId: null,
        paddlePriceId: null,
        paddleTransactionId: null,
        paddleCustomerId: null,
        email: null,
      })
    }
    return { ...this.installs.get(id)! }
  }

  async findBySubscription(subscriptionId: string): Promise<Install | null> {
    for (const install of this.installs.values()) if (install.subscriptionId === subscriptionId) return { ...install }
    return null
  }

  async dailySeconds(key: string, day: string): Promise<number> {
    return this.daily.get(`${key}|${day}`) ?? 0
  }

  async addDaily(key: string, amount: number, day: string): Promise<void> {
    this.daily.set(`${key}|${day}`, (this.daily.get(`${key}|${day}`) ?? 0) + amount)
  }

  async addUsage(id: string, seconds: number, day: string, countFree: boolean, ipKey: string | null): Promise<void> {
    const bump = (key: string) => this.daily.set(`${key}|${day}`, (this.daily.get(`${key}|${day}`) ?? 0) + seconds)
    bump(`install:${id}`)
    if (ipKey) bump(ipKey)
    const install = this.installs.get(id)
    if (install && countFree) install.usedSeconds += seconds
  }

  async setPro(id: string, proUntil: number | null, fields: ProFields): Promise<void> {
    const install = this.installs.get(id)
    if (!install) return
    install.plan = "pro"
    install.proUntil = proUntil
    install.subscriptionId = fields.subscriptionId ?? install.subscriptionId
    install.paddlePriceId = fields.paddlePriceId ?? install.paddlePriceId
    install.paddleTransactionId = fields.paddleTransactionId ?? install.paddleTransactionId
    install.paddleCustomerId = fields.paddleCustomerId ?? install.paddleCustomerId
    install.email = fields.email ?? install.email
  }

  async recordCheckout(event: CheckoutEvent): Promise<void> {
    this.checkouts.push({ ...event })
  }

  async addWaitlist(entry: WaitlistEntry): Promise<void> {
    const existing = this.waitlist.get(entry.email)
    this.waitlist.set(entry.email, {
      email: entry.email,
      os: entry.os || existing?.os || "",
      installId: entry.installId ?? existing?.installId ?? null,
      createdAt: existing?.createdAt ?? entry.createdAt,
    })
  }
}
