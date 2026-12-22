import type { Install } from "./plan.js"
import type { CheckoutEvent, EmailCode, ProFields, Session, Store, User, WaitlistEntry } from "./store.js"

export class MemoryStore implements Store {
  readonly installs = new Map<string, Install>()
  readonly daily = new Map<string, number>()
  readonly checkouts: CheckoutEvent[] = []
  readonly waitlist = new Map<string, WaitlistEntry>()
  readonly users = new Map<string, User>()
  readonly installUsers = new Map<string, string>()
  readonly sessions = new Map<string, Session>()
  readonly emailCodes = new Map<string, EmailCode>()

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

  async getUser(id: string): Promise<User | null> {
    const user = this.users.get(id)
    return user ? { ...user } : null
  }

  async getUserByGoogleSub(googleSub: string): Promise<User | null> {
    if (!googleSub) return null
    for (const user of this.users.values()) if (user.googleSub === googleSub) return { ...user }
    return null
  }

  async getUserByEmail(email: string): Promise<User | null> {
    for (const user of this.users.values()) if (user.email === email) return { ...user }
    return null
  }

  async createUser(user: User): Promise<User> {
    this.users.set(user.id, { ...user })
    return { ...user }
  }

  async updateUserProfile(id: string, email: string, name: string): Promise<void> {
    const user = this.users.get(id)
    if (!user) return
    user.email = email
    user.name = name
  }

  async setUserGoogleSub(id: string, googleSub: string): Promise<void> {
    const user = this.users.get(id)
    if (!user) return
    user.googleSub = googleSub
  }

  async putEmailCode(email: string, codeHash: string, expiresAt: number, createdAt: number): Promise<void> {
    this.emailCodes.set(email, { email, codeHash, expiresAt, attempts: 0, createdAt })
  }

  async getEmailCode(email: string): Promise<EmailCode | null> {
    const code = this.emailCodes.get(email)
    return code ? { ...code } : null
  }

  async bumpEmailCodeAttempt(email: string): Promise<void> {
    const code = this.emailCodes.get(email)
    if (code) code.attempts += 1
  }

  async deleteEmailCode(email: string): Promise<void> {
    this.emailCodes.delete(email)
  }

  async saveUserEntitlement(user: User): Promise<void> {
    const current = this.users.get(user.id)
    if (!current) return
    current.usedSeconds = user.usedSeconds
    current.plan = user.plan
    current.proUntil = user.proUntil
    current.subscriptionId = user.subscriptionId
    current.paddlePriceId = user.paddlePriceId
    current.paddleTransactionId = user.paddleTransactionId
    current.paddleCustomerId = user.paddleCustomerId
  }

  async addUserUsage(id: string, seconds: number, day: string, countFree: boolean, ipKey: string | null): Promise<void> {
    const bump = (key: string) => this.daily.set(`${key}|${day}`, (this.daily.get(`${key}|${day}`) ?? 0) + seconds)
    bump(`user:${id}`)
    if (ipKey) bump(ipKey)
    const user = this.users.get(id)
    if (user && countFree) user.usedSeconds += seconds
  }

  async setUserPro(id: string, proUntil: number | null, fields: ProFields): Promise<void> {
    const user = this.users.get(id)
    if (!user) return
    user.plan = "pro"
    user.proUntil = proUntil
    user.subscriptionId = fields.subscriptionId ?? user.subscriptionId
    user.paddlePriceId = fields.paddlePriceId ?? user.paddlePriceId
    user.paddleTransactionId = fields.paddleTransactionId ?? user.paddleTransactionId
    user.paddleCustomerId = fields.paddleCustomerId ?? user.paddleCustomerId
  }

  async getInstallUserId(installId: string): Promise<string | null> {
    return this.installUsers.get(installId) ?? null
  }

  async linkInstall(installId: string, userId: string): Promise<void> {
    this.installUsers.set(installId, userId)
  }

  async syncInstallEntitlement(installId: string, user: User): Promise<void> {
    const install = this.installs.get(installId)
    if (!install) return
    install.usedSeconds = user.usedSeconds
    install.plan = user.plan
    install.proUntil = user.proUntil
    install.subscriptionId = user.subscriptionId
    install.paddlePriceId = user.paddlePriceId
    install.paddleTransactionId = user.paddleTransactionId
    install.paddleCustomerId = user.paddleCustomerId
    install.email = user.email
  }

  async createSession(session: Session): Promise<void> {
    this.sessions.set(session.tokenHash, { ...session })
  }

  async getSession(tokenHash: string, now: number): Promise<Session | null> {
    const session = this.sessions.get(tokenHash)
    if (!session || session.expiresAt <= now) return null
    return { ...session }
  }

  async deleteSession(tokenHash: string): Promise<void> {
    this.sessions.delete(tokenHash)
  }
}
