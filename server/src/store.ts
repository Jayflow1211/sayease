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
