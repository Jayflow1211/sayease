import { handle } from "./app.js"
import { D1Store, type D1Database } from "./store.js"

type Env = {
  DB: D1Database
  GROQ_API_KEY: string
  LEMON_WEBHOOK_SECRET: string
  IP_SALT: string
  FREE_SECONDS: string
  FREE_IP_DAILY_SECONDS: string
  PRO_DAILY_SECONDS: string
  CHECKOUT_MONTHLY: string
  CHECKOUT_YEARLY: string
  CHECKOUT_LIFETIME: string
  LIFETIME_VARIANT_ID: string
  LEMON_STORE_ID: string
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handle(request, {
      store: new D1Store(env.DB),
      fetch: (input, init) => fetch(input, init),
      now: () => Date.now(),
      config: {
        groqApiKey: env.GROQ_API_KEY,
        webhookSecret: env.LEMON_WEBHOOK_SECRET,
        ipSalt: env.IP_SALT,
        limits: {
          freeSeconds: Number(env.FREE_SECONDS) || 1800,
          freeIpDailySeconds: Number(env.FREE_IP_DAILY_SECONDS) || 3600,
          proDailySeconds: Number(env.PRO_DAILY_SECONDS) || 10800,
        },
        checkout: { monthly: env.CHECKOUT_MONTHLY, yearly: env.CHECKOUT_YEARLY, lifetime: env.CHECKOUT_LIFETIME },
        lifetimeVariantId: env.LIFETIME_VARIANT_ID,
        storeId: env.LEMON_STORE_ID === "REPLACE" ? "" : env.LEMON_STORE_ID,
      },
    })
  },
}
