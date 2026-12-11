import { handle, type Config } from "./app.js"
import { D1Store, type D1Database } from "./store.js"

type Env = {
  DB: D1Database
  GROQ_API_KEY: string
  IP_SALT: string
  FREE_SECONDS: string
  FREE_IP_DAILY_SECONDS: string
  PRO_DAILY_SECONDS: string
  PADDLE_ENV?: string
  PADDLE_API_KEY?: string
  PADDLE_PRICE_MONTHLY?: string
  PADDLE_PRICE_YEARLY?: string
  PADDLE_PRICE_LIFETIME?: string
  PADDLE_WEBHOOK_SECRET?: string
  PADDLE_CLIENT_TOKEN?: string
  ALERT_WEBHOOK_URL?: string
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
  SAYEASE_GOOGLE_CLIENT_SECRET?: string
}

type WorkerContext = {
  waitUntil(promise: Promise<unknown>): void
}

function paddlePrices(env: Env): Config["paddlePrices"] {
  const monthly = env.PADDLE_PRICE_MONTHLY
  const yearly = env.PADDLE_PRICE_YEARLY
  const lifetime = env.PADDLE_PRICE_LIFETIME
  if (!monthly || !yearly || !lifetime) return null
  return { monthly, yearly, lifetime }
}

function paddleConfig(env: Env): Config["paddle"] {
  if (env.PADDLE_ENV && env.PADDLE_ENV !== "sandbox" && env.PADDLE_ENV !== "production") {
    throw new Error("PADDLE_ENV must be sandbox or production")
  }
  const environment = env.PADDLE_ENV === "production" ? "production" : env.PADDLE_ENV === "sandbox" ? "sandbox" : undefined
  const apiKey = env.PADDLE_API_KEY
  const monthly = env.PADDLE_PRICE_MONTHLY
  const yearly = env.PADDLE_PRICE_YEARLY
  const lifetime = env.PADDLE_PRICE_LIFETIME
  if (!environment || !apiKey || !monthly || !yearly || !lifetime) return undefined
  return { environment, apiKey, prices: { monthly, yearly, lifetime } }
}

export default {
  fetch(request: Request, env: Env, ctx?: WorkerContext): Promise<Response> {
    return handle(request, {
      store: new D1Store(env.DB),
      fetch: (input, init) => fetch(input, init),
      now: () => Date.now(),
      waitUntil: ctx ? (promise) => ctx.waitUntil(promise) : undefined,
      config: {
        groqApiKey: env.GROQ_API_KEY,
        ipSalt: env.IP_SALT,
        limits: {
          freeSeconds: Number(env.FREE_SECONDS) || 1800,
          freeIpDailySeconds: Number(env.FREE_IP_DAILY_SECONDS) || 3600,
          proDailySeconds: Number(env.PRO_DAILY_SECONDS) || 10800,
        },
        paddle: paddleConfig(env),
        paddleWebhookSecret: env.PADDLE_WEBHOOK_SECRET ?? "",
        paddlePrices: paddlePrices(env),
        paddleClientToken: env.PADDLE_CLIENT_TOKEN ?? "",
        paddleEnvironment: env.PADDLE_ENV === "sandbox" || env.PADDLE_ENV === "production" ? env.PADDLE_ENV : "",
        alertWebhookUrl: env.ALERT_WEBHOOK_URL,
        googleOAuth:
          env.GOOGLE_CLIENT_ID && (env.GOOGLE_CLIENT_SECRET || env.SAYEASE_GOOGLE_CLIENT_SECRET)
            ? {
                clientId: env.GOOGLE_CLIENT_ID,
                clientSecret: (env.GOOGLE_CLIENT_SECRET || env.SAYEASE_GOOGLE_CLIENT_SECRET)!,
              }
            : undefined,
      },
    })
  },
}
