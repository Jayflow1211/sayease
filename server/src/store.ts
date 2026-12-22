import type { Install } from "./plan.js"

export type ProFields = {
  subscriptionId?: string
  paddlePriceId?: string
  paddleTransactionId?: string
  paddleCustomerId?: string
  email?: string
}

export type CheckoutEvent = {
  installId: string
  plan: "monthly" | "yearly" | "lifetime"
  transactionId: string | null
  status: "created" | "failed"
  createdAt: number
}

export type WaitlistEntry = {
  email: string
  os: string
  installId: string | null
  createdAt: number
}

export type User = {
  id: string
  googleSub: string
  email: string
  name: string
  createdAt: number
  usedSeconds: number
  plan: "free" | "pro"
  proUntil: number | null
  subscriptionId: string | null
  paddlePriceId: string | null
  paddleTransactionId: string | null
  paddleCustomerId: string | null
}

export type Session = {
  tokenHash: string
  userId: string
  installId: string
  createdAt: number
  expiresAt: number
}

export type EmailCode = {
  email: string
  codeHash: string
  expiresAt: number
  attempts: number
  createdAt: number
}

export interface Store {
  getInstall(id: string): Promise<Install | null>
  createInstall(id: string, now: number): Promise<Install>
  findBySubscription(subscriptionId: string): Promise<Install | null>
  dailySeconds(key: string, day: string): Promise<number>
  addDaily(key: string, amount: number, day: string): Promise<void>
  addUsage(id: string, seconds: number, day: string, countFree: boolean, ipKey: string | null): Promise<void>
  setPro(id: string, proUntil: number | null, fields: ProFields): Promise<void>
  recordCheckout(event: CheckoutEvent): Promise<void>
  addWaitlist(entry: WaitlistEntry): Promise<void>
  getUser(id: string): Promise<User | null>
  getUserByGoogleSub(googleSub: string): Promise<User | null>
  getUserByEmail(email: string): Promise<User | null>
  createUser(user: User): Promise<User>
  updateUserProfile(id: string, email: string, name: string): Promise<void>
  setUserGoogleSub(id: string, googleSub: string): Promise<void>
  putEmailCode(email: string, codeHash: string, expiresAt: number, createdAt: number): Promise<void>
  getEmailCode(email: string): Promise<EmailCode | null>
  bumpEmailCodeAttempt(email: string): Promise<void>
  deleteEmailCode(email: string): Promise<void>
  saveUserEntitlement(user: User): Promise<void>
  addUserUsage(id: string, seconds: number, day: string, countFree: boolean, ipKey: string | null): Promise<void>
  setUserPro(id: string, proUntil: number | null, fields: ProFields): Promise<void>
  getInstallUserId(installId: string): Promise<string | null>
  linkInstall(installId: string, userId: string): Promise<void>
  syncInstallEntitlement(installId: string, user: User): Promise<void>
  createSession(session: Session): Promise<void>
  getSession(tokenHash: string, now: number): Promise<Session | null>
  deleteSession(tokenHash: string): Promise<void>
}

type D1Result<T> = { results: T[] }
type D1Statement = {
  bind(...values: unknown[]): D1Statement
  first<T>(): Promise<T | null>
  run(): Promise<unknown>
  all<T>(): Promise<D1Result<T>>
}
export type D1Database = {
  prepare(sql: string): D1Statement
  batch(statements: D1Statement[]): Promise<unknown>
}

type Row = {
  id: string
  used_seconds: number
  plan: string
  pro_until: number | null
  subscription_id: string | null
  paddle_price_id: string | null
  paddle_transaction_id: string | null
  paddle_customer_id: string | null
  email: string | null
  user_id?: string | null
}

type UserRow = {
  id: string
  google_sub: string | null
  email: string
  name: string
  created_at: number
  used_seconds: number
  plan: string
  pro_until: number | null
  subscription_id: string | null
  paddle_price_id: string | null
  paddle_transaction_id: string | null
  paddle_customer_id: string | null
}

export class D1Store implements Store {
  constructor(private readonly db: D1Database) {}

  async getInstall(id: string): Promise<Install | null> {
    const row = await this.db.prepare("SELECT * FROM installs WHERE id = ?").bind(id).first<Row>()
    return row ? toInstall(row) : null
  }

  async createInstall(id: string, now: number): Promise<Install> {
    await this.db.prepare("INSERT OR IGNORE INTO installs (id, created_at) VALUES (?, ?)").bind(id, now).run()
    const install = await this.getInstall(id)
    if (!install) throw new Error("Could not create install")
    return install
  }

  async findBySubscription(subscriptionId: string): Promise<Install | null> {
    const row = await this.db.prepare("SELECT * FROM installs WHERE subscription_id = ?").bind(subscriptionId).first<Row>()
    return row ? toInstall(row) : null
  }

  async dailySeconds(key: string, day: string): Promise<number> {
    const row = await this.db.prepare("SELECT seconds FROM daily_usage WHERE key = ? AND day = ?").bind(key, day).first<{ seconds: number }>()
    return row?.seconds ?? 0
  }

  async addDaily(key: string, amount: number, day: string): Promise<void> {
    await this.db
      .prepare("INSERT INTO daily_usage (key, day, seconds) VALUES (?, ?, ?) ON CONFLICT (key, day) DO UPDATE SET seconds = seconds + excluded.seconds")
      .bind(key, day, amount)
      .run()
  }

  async addUsage(id: string, seconds: number, day: string, countFree: boolean, ipKey: string | null): Promise<void> {
    const upsert = "INSERT INTO daily_usage (key, day, seconds) VALUES (?, ?, ?) ON CONFLICT (key, day) DO UPDATE SET seconds = seconds + excluded.seconds"
    const statements = [this.db.prepare(upsert).bind(`install:${id}`, day, seconds)]
    if (countFree) statements.push(this.db.prepare("UPDATE installs SET used_seconds = used_seconds + ? WHERE id = ?").bind(seconds, id))
    if (ipKey) statements.push(this.db.prepare(upsert).bind(ipKey, day, seconds))
    await this.db.batch(statements)
  }

  async setPro(id: string, proUntil: number | null, fields: ProFields): Promise<void> {
    await this.db
      .prepare(
        `UPDATE installs SET plan = 'pro', pro_until = ?,
          subscription_id = COALESCE(?, subscription_id),
          paddle_price_id = COALESCE(?, paddle_price_id),
          paddle_transaction_id = COALESCE(?, paddle_transaction_id),
          paddle_customer_id = COALESCE(?, paddle_customer_id),
          email = COALESCE(?, email)
        WHERE id = ?`,
      )
      .bind(
        proUntil,
        fields.subscriptionId ?? null,
        fields.paddlePriceId ?? null,
        fields.paddleTransactionId ?? null,
        fields.paddleCustomerId ?? null,
        fields.email ?? null,
        id,
      )
      .run()
  }

  async recordCheckout(event: CheckoutEvent): Promise<void> {
    await this.db
      .prepare("INSERT INTO checkout_events (install_id, plan, transaction_id, status, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(event.installId, event.plan, event.transactionId, event.status, event.createdAt)
      .run()
  }

  async addWaitlist(entry: WaitlistEntry): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO waitlist (email, os, install_id, created_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (email) DO UPDATE SET
           os = CASE WHEN excluded.os != '' THEN excluded.os ELSE waitlist.os END,
           install_id = COALESCE(excluded.install_id, waitlist.install_id)`,
      )
      .bind(entry.email, entry.os, entry.installId, entry.createdAt)
      .run()
  }

  async getUser(id: string): Promise<User | null> {
    const row = await this.db.prepare("SELECT * FROM users WHERE id = ?").bind(id).first<UserRow>()
    return row ? toUser(row) : null
  }

  async getUserByGoogleSub(googleSub: string): Promise<User | null> {
    const row = await this.db.prepare("SELECT * FROM users WHERE google_sub = ?").bind(googleSub).first<UserRow>()
    return row ? toUser(row) : null
  }

  async getUserByEmail(email: string): Promise<User | null> {
    const row = await this.db.prepare("SELECT * FROM users WHERE email = ?").bind(email).first<UserRow>()
    return row ? toUser(row) : null
  }

  async createUser(user: User): Promise<User> {
    await this.db
      .prepare(
        `INSERT INTO users (
          id, google_sub, email, name, created_at, used_seconds, plan, pro_until,
          subscription_id, paddle_price_id, paddle_transaction_id, paddle_customer_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        user.id,
        user.googleSub || null,
        user.email,
        user.name,
        user.createdAt,
        user.usedSeconds,
        user.plan,
        user.proUntil,
        user.subscriptionId,
        user.paddlePriceId,
        user.paddleTransactionId,
        user.paddleCustomerId,
      )
      .run()
    const created = await this.getUser(user.id)
    if (!created) throw new Error("Could not create user")
    return created
  }

  async updateUserProfile(id: string, email: string, name: string): Promise<void> {
    await this.db.prepare("UPDATE users SET email = ?, name = ? WHERE id = ?").bind(email, name, id).run()
  }

  async setUserGoogleSub(id: string, googleSub: string): Promise<void> {
    await this.db.prepare("UPDATE users SET google_sub = ? WHERE id = ?").bind(googleSub, id).run()
  }

  async putEmailCode(email: string, codeHash: string, expiresAt: number, createdAt: number): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO email_codes (email, code_hash, expires_at, attempts, created_at) VALUES (?, ?, ?, 0, ?)
         ON CONFLICT(email) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, created_at = excluded.created_at`,
      )
      .bind(email, codeHash, expiresAt, createdAt)
      .run()
  }

  async getEmailCode(email: string): Promise<EmailCode | null> {
    const row = await this.db
      .prepare("SELECT email, code_hash, expires_at, attempts, created_at FROM email_codes WHERE email = ?")
      .bind(email)
      .first<{ email: string; code_hash: string; expires_at: number; attempts: number; created_at: number }>()
    if (!row) return null
    return { email: row.email, codeHash: row.code_hash, expiresAt: row.expires_at, attempts: row.attempts, createdAt: row.created_at }
  }

  async bumpEmailCodeAttempt(email: string): Promise<void> {
    await this.db.prepare("UPDATE email_codes SET attempts = attempts + 1 WHERE email = ?").bind(email).run()
  }

  async deleteEmailCode(email: string): Promise<void> {
    await this.db.prepare("DELETE FROM email_codes WHERE email = ?").bind(email).run()
  }

  async saveUserEntitlement(user: User): Promise<void> {
    await this.db
      .prepare(
        `UPDATE users SET used_seconds = ?, plan = ?, pro_until = ?,
          subscription_id = ?, paddle_price_id = ?, paddle_transaction_id = ?, paddle_customer_id = ?
        WHERE id = ?`,
      )
      .bind(
        user.usedSeconds,
        user.plan,
        user.proUntil,
        user.subscriptionId,
        user.paddlePriceId,
        user.paddleTransactionId,
        user.paddleCustomerId,
        user.id,
      )
      .run()
  }

  async addUserUsage(id: string, seconds: number, day: string, countFree: boolean, ipKey: string | null): Promise<void> {
    const upsert = "INSERT INTO daily_usage (key, day, seconds) VALUES (?, ?, ?) ON CONFLICT (key, day) DO UPDATE SET seconds = seconds + excluded.seconds"
    const statements = [this.db.prepare(upsert).bind(`user:${id}`, day, seconds)]
    if (countFree) statements.push(this.db.prepare("UPDATE users SET used_seconds = used_seconds + ? WHERE id = ?").bind(seconds, id))
    if (ipKey) statements.push(this.db.prepare(upsert).bind(ipKey, day, seconds))
    await this.db.batch(statements)
  }

  async setUserPro(id: string, proUntil: number | null, fields: ProFields): Promise<void> {
    await this.db
      .prepare(
        `UPDATE users SET plan = 'pro', pro_until = ?,
          subscription_id = COALESCE(?, subscription_id),
          paddle_price_id = COALESCE(?, paddle_price_id),
          paddle_transaction_id = COALESCE(?, paddle_transaction_id),
          paddle_customer_id = COALESCE(?, paddle_customer_id)
        WHERE id = ?`,
      )
      .bind(
        proUntil,
        fields.subscriptionId ?? null,
        fields.paddlePriceId ?? null,
        fields.paddleTransactionId ?? null,
        fields.paddleCustomerId ?? null,
        id,
      )
      .run()
  }

  async getInstallUserId(installId: string): Promise<string | null> {
    const row = await this.db.prepare("SELECT user_id FROM installs WHERE id = ?").bind(installId).first<{ user_id: string | null }>()
    return row?.user_id ?? null
  }

  async linkInstall(installId: string, userId: string): Promise<void> {
    await this.db.prepare("UPDATE installs SET user_id = ? WHERE id = ?").bind(userId, installId).run()
  }

  async syncInstallEntitlement(installId: string, user: User): Promise<void> {
    await this.db
      .prepare(
        `UPDATE installs SET used_seconds = ?, plan = ?, pro_until = ?,
          subscription_id = ?, paddle_price_id = ?, paddle_transaction_id = ?,
          paddle_customer_id = ?, email = ?
        WHERE id = ?`,
      )
      .bind(
        user.usedSeconds,
        user.plan,
        user.proUntil,
        user.subscriptionId,
        user.paddlePriceId,
        user.paddleTransactionId,
        user.paddleCustomerId,
        user.email,
        installId,
      )
      .run()
  }

  async createSession(session: Session): Promise<void> {
    await this.db
      .prepare("INSERT INTO sessions (token_hash, user_id, install_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?)")
      .bind(session.tokenHash, session.userId, session.installId, session.createdAt, session.expiresAt)
      .run()
  }

  async getSession(tokenHash: string, now: number): Promise<Session | null> {
    const row = await this.db
      .prepare("SELECT token_hash, user_id, install_id, created_at, expires_at FROM sessions WHERE token_hash = ?")
      .bind(tokenHash)
      .first<{ token_hash: string; user_id: string; install_id: string; created_at: number; expires_at: number }>()
    if (!row || row.expires_at <= now) return null
    return {
      tokenHash: row.token_hash,
      userId: row.user_id,
      installId: row.install_id,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
    }
  }

  async deleteSession(tokenHash: string): Promise<void> {
    await this.db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run()
  }
}

function toInstall(row: Row): Install {
  return {
    id: row.id,
    usedSeconds: row.used_seconds,
    plan: row.plan === "pro" ? "pro" : "free",
    proUntil: row.pro_until,
    subscriptionId: row.subscription_id,
    paddlePriceId: row.paddle_price_id ?? null,
    paddleTransactionId: row.paddle_transaction_id ?? null,
    paddleCustomerId: row.paddle_customer_id ?? null,
    email: row.email ?? null,
  }
}

function toUser(row: UserRow): User {
  return {
    id: row.id,
    googleSub: row.google_sub ?? "",
    email: row.email,
    name: row.name,
    createdAt: row.created_at,
    usedSeconds: row.used_seconds,
    plan: row.plan === "pro" ? "pro" : "free",
    proUntil: row.pro_until,
    subscriptionId: row.subscription_id,
    paddlePriceId: row.paddle_price_id ?? null,
    paddleTransactionId: row.paddle_transaction_id ?? null,
    paddleCustomerId: row.paddle_customer_id ?? null,
  }
}
