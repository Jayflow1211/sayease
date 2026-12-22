import { isPro, type Install } from "./plan.js"
import type { Session, Store, User } from "./store.js"

const SESSION_TTL_MS = 365 * 24 * 60 * 60 * 1000

export type GoogleProfile = {
  email: string
  name: string
  sub: string
}

export async function hashToken(token: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)))
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("")
}

export function newSessionToken(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return base64Url(bytes)
}

export function bearerToken(request: Request): string {
  const header = request.headers.get("Authorization") ?? ""
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim())
  return match?.[1] ?? ""
}

export function isDesktopPlatform(request: Request): boolean {
  const platform = (request.headers.get("X-SayEase-Platform") ?? "").trim().toLowerCase()
  return platform === "windows" || platform === "macos"
}

export function entitlementInstall(install: Install, user: User): Install {
  return {
    ...install,
    usedSeconds: user.usedSeconds,
    plan: user.plan,
    proUntil: user.proUntil,
    subscriptionId: user.subscriptionId,
    paddlePriceId: user.paddlePriceId,
    paddleTransactionId: user.paddleTransactionId,
    paddleCustomerId: user.paddleCustomerId,
    email: user.email,
  }
}

export async function registerGoogleAccount(
  store: Store,
  profile: GoogleProfile,
  install: Install,
  now: number,
): Promise<{ user: User; token: string }> {
  let user = await store.getUserByGoogleSub(profile.sub)
  if (!user) user = await store.getUserByEmail(profile.email)
  if (!user) {
    user = await store.createUser({
      id: crypto.randomUUID(),
      googleSub: profile.sub,
      email: profile.email,
      name: profile.name,
      createdAt: now,
      ...(await newAccountEntitlement(store, install)),
    })
  } else {
    if (!user.googleSub) await store.setUserGoogleSub(user.id, profile.sub)
    await store.updateUserProfile(user.id, profile.email, profile.name)
    user = await mergeOwnedInstall(store, user, install, now)
    user = { ...user, email: profile.email, name: profile.name, googleSub: user.googleSub || profile.sub }
  }

  return finishAccountSession(store, user, install, now)
}

export async function registerEmailAccount(
  store: Store,
  email: string,
  install: Install,
  now: number,
): Promise<{ user: User; token: string }> {
  let user = await store.getUserByEmail(email)
  if (!user) {
    user = await store.createUser({
      id: crypto.randomUUID(),
      googleSub: "",
      email,
      name: "",
      createdAt: now,
      ...(await newAccountEntitlement(store, install)),
    })
  } else {
    user = await mergeOwnedInstall(store, user, install, now)
  }
  return finishAccountSession(store, user, install, now)
}

async function finishAccountSession(
  store: Store,
  user: User,
  install: Install,
  now: number,
): Promise<{ user: User; token: string }> {
  await store.linkInstall(install.id, user.id)
  await store.syncInstallEntitlement(install.id, user)

  const token = newSessionToken()
  const session: Session = {
    tokenHash: await hashToken(token),
    userId: user.id,
    installId: install.id,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  }
  await store.createSession(session)
  return { user, token }
}

export function newEmailCode(): string {
  const bytes = new Uint8Array(4)
  crypto.getRandomValues(bytes)
  const value = ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0
  return String(value % 1_000_000).padStart(6, "0")
}

export async function hashEmailCode(email: string, code: string, salt: string): Promise<string> {
  return hashToken(`${salt}:${email}:${code}`)
}

export async function syncInstallProToUser(
  store: Store,
  installId: string,
  proUntil: number | null,
  fields: Parameters<Store["setPro"]>[2],
  revoke: boolean,
): Promise<void> {
  const userId = await store.getInstallUserId(installId)
  if (!userId) return
  if (revoke) {
    const user = await store.getUser(userId)
    if (!user) return
    await store.saveUserEntitlement({ ...user, plan: "pro", proUntil })
    return
  }
  await store.setUserPro(userId, proUntil, fields)
}

async function newAccountEntitlement(store: Store, install: Install) {
  const linked = await store.getInstallUserId(install.id)
  if (linked) {
    return {
      usedSeconds: 0,
      plan: "free" as const,
      proUntil: null,
      subscriptionId: null,
      paddlePriceId: null,
      paddleTransactionId: null,
      paddleCustomerId: null,
    }
  }
  return {
    usedSeconds: install.usedSeconds,
    plan: install.plan,
    proUntil: install.proUntil,
    subscriptionId: install.subscriptionId,
    paddlePriceId: install.paddlePriceId,
    paddleTransactionId: install.paddleTransactionId,
    paddleCustomerId: install.paddleCustomerId,
  }
}

async function mergeOwnedInstall(store: Store, user: User, install: Install, now: number): Promise<User> {
  const linked = await store.getInstallUserId(install.id)
  if (linked && linked !== user.id) return user
  const next = mergeEntitlement(user, install, now)
  await store.saveUserEntitlement(next)
  return next
}

function mergeEntitlement(user: User, install: Install, now: number): User {
  const next = { ...user }
  next.usedSeconds = Math.max(user.usedSeconds, install.usedSeconds)
  const userPro = isPro(asInstall(user), now)
  const installPro = isPro(install, now)
  if (installPro && !userPro) {
    next.plan = "pro"
    next.proUntil = install.proUntil
    next.subscriptionId = install.subscriptionId
    next.paddlePriceId = install.paddlePriceId
    next.paddleTransactionId = install.paddleTransactionId
    next.paddleCustomerId = install.paddleCustomerId
  }
  return next
}

function asInstall(user: User): Install {
  return {
    id: user.id,
    usedSeconds: user.usedSeconds,
    plan: user.plan,
    proUntil: user.proUntil,
    subscriptionId: user.subscriptionId,
    paddlePriceId: user.paddlePriceId,
    paddleTransactionId: user.paddleTransactionId,
    paddleCustomerId: user.paddleCustomerId,
    email: user.email,
  }
}

function base64Url(bytes: Uint8Array): string {
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")
}
