import { parseASRProvider, parseLLMProvider, parseSecretKeyName } from "./ai/profiles.js"
import type { ProfileOverrides, ProviderSecrets } from "./ai/types.js"
import { handle, type Config } from "./app.js"
import { D1Store, type D1Database } from "./store.js"

type Env = {
  DB: D1Database
  GROQ_API_KEY: string
  OPENAI_API_KEY?: string
  DEEPGRAM_API_KEY?: string
  GEMINI_API_KEY?: string
  OPENROUTER_API_KEY?: string
  CUSTOM_ASR_API_KEY?: string
  CUSTOM_LLM_API_KEY?: string
  ACTIVE_PROFILE?: string
  ASR_PROVIDER?: string
  ASR_BASE_URL?: string
  ASR_MODEL?: string
  ASR_API_KEY_ENV?: string
  LLM_PROVIDER?: string
  LLM_BASE_URL?: string
  LLM_MODEL?: string
  LLM_API_KEY_ENV?: string
  LLM_TEMPERATURE?: string
  LLM_REASONING_EFFORT?: string
  FAST_PATH_MAX_WORDS?: string
  EVAL_API_KEY?: string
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
  OPS_ALERT_WEBHOOK_URL?: string
  OPS_ALERT_EMAIL?: string
  EMAIL?: {
    send(message: {
      to: string
      from: string
      subject: string
      text: string
    }): Promise<{ messageId: string }>
  }
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
  SAYEASE_GOOGLE_CLIENT_SECRET?: string
}

type WorkerContext = {
  waitUntil(promise: Promise<unknown>): void
}

function aiSecrets(env: Env): ProviderSecrets {
  return {
    GROQ_API_KEY: env.GROQ_API_KEY,
    OPENAI_API_KEY: env.OPENAI_API_KEY,
    DEEPGRAM_API_KEY: env.DEEPGRAM_API_KEY,
    GEMINI_API_KEY: env.GEMINI_API_KEY,
    OPENROUTER_API_KEY: env.OPENROUTER_API_KEY,
    CUSTOM_ASR_API_KEY: env.CUSTOM_ASR_API_KEY,
    CUSTOM_LLM_API_KEY: env.CUSTOM_LLM_API_KEY,
  }
}

function aiProfileOverrides(env: Env): ProfileOverrides {
  const temp = env.LLM_TEMPERATURE !== undefined ? Number(env.LLM_TEMPERATURE) : undefined
  const fastWords = env.FAST_PATH_MAX_WORDS !== undefined ? Number(env.FAST_PATH_MAX_WORDS) : undefined
  const effort =
    env.LLM_REASONING_EFFORT === "low" ||
    env.LLM_REASONING_EFFORT === "medium" ||
    env.LLM_REASONING_EFFORT === "high" ||
    env.LLM_REASONING_EFFORT === "none"
      ? env.LLM_REASONING_EFFORT
      : undefined
  return {
    activeProfile: env.ACTIVE_PROFILE?.trim() || undefined,
    asrProvider: parseASRProvider(env.ASR_PROVIDER?.trim()),
    asrBaseUrl: env.ASR_BASE_URL?.trim() || undefined,
    asrModel: env.ASR_MODEL?.trim() || undefined,
    asrApiKeyEnv: parseSecretKeyName(env.ASR_API_KEY_ENV?.trim()),
    llmProvider: parseLLMProvider(env.LLM_PROVIDER?.trim()),
    llmBaseUrl: env.LLM_BASE_URL?.trim() || undefined,
    llmModel: env.LLM_MODEL?.trim() || undefined,
    llmApiKeyEnv: parseSecretKeyName(env.LLM_API_KEY_ENV?.trim()),
    llmTemperature: temp !== undefined && Number.isFinite(temp) ? temp : undefined,
    llmReasoningEffort: effort,
    fastPathMaxWords: fastWords !== undefined && Number.isFinite(fastWords) ? fastWords : undefined,
  }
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
  const prices = paddlePrices(env)
  if (!environment || !apiKey || !prices) return undefined
  return { environment, apiKey, prices }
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
        aiSecrets: aiSecrets(env),
        aiProfile: aiProfileOverrides(env),
        evalApiKey: env.EVAL_API_KEY,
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
        alertWebhookUrl: env.OPS_ALERT_WEBHOOK_URL,
        opsAlertEmail: env.OPS_ALERT_EMAIL,
        opsEmail: env.EMAIL,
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
