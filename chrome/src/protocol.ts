import { isStatus, type Status } from "./api.js"

export type SwAction = "start" | "stop" | "cancel" | "options" | "panel" | "status"

export const REWRITE_MODES = ["proofread", "email", "shorter", "my_style"] as const
export type RewriteMode = (typeof REWRITE_MODES)[number]

export type SwRequest =
  | { target: "sw"; action: SwAction }
  | { target: "sw"; action: "rewrite"; mode: RewriteMode; text: string }
  | { target: "sw"; action: "add-vocab"; term: string }
  | { target: "sw"; action: "remove-vocab"; term: string }

export type ContentRequest =
  | { target: "content"; action: "host" }
  | { target: "content"; action: "toggle-dictation" }

export type SidepanelRequest =
  | { target: "sidepanel"; action: "toggle-dictation" }
  | { target: "sidepanel"; action: "focus-style" }

export type OffscreenRequest =
  | { target: "offscreen"; action: "start"; owner: string }
  | { target: "offscreen"; action: "cancel"; owner: string }
  | { target: "offscreen"; action: "stop"; owner: string; api: string; installId: string; vocabulary?: string[] }

export type SwResponse =
  | { ok: true; text?: string; status?: Status; added?: boolean; removed?: boolean }
  | { ok: false; error: string; code?: string; status?: Status }

export type OffscreenResponse =
  | { ok: true; text?: string; elapsedMs?: number; status?: Status }
  | { ok: false; error: string; code?: string; status?: Status }

const SW_ACTIONS: readonly unknown[] = ["start", "stop", "cancel", "options", "panel", "status"]

export function isRewriteMode(value: unknown): value is RewriteMode {
  return typeof value === "string" && (REWRITE_MODES as readonly string[]).includes(value)
}

export function isSwRequest(value: unknown): value is SwRequest {
  if (typeof value !== "object" || value === null) return false
  const candidate = value as { target?: unknown; action?: unknown; mode?: unknown; text?: unknown; term?: unknown }
  if (candidate.target !== "sw") return false
  if (candidate.action === "rewrite") return isRewriteMode(candidate.mode) && typeof candidate.text === "string"
  if (candidate.action === "add-vocab" || candidate.action === "remove-vocab") return typeof candidate.term === "string"
  return SW_ACTIONS.includes(candidate.action)
}

export function isContentRequest(value: unknown): value is ContentRequest {
  if (typeof value !== "object" || value === null) return false
  const candidate = value as { target?: unknown; action?: unknown }
  return candidate.target === "content" && (candidate.action === "host" || candidate.action === "toggle-dictation")
}

export function isOffscreenRequest(value: unknown): value is OffscreenRequest {
  if (typeof value !== "object" || value === null) return false
  const candidate = value as { target?: unknown; action?: unknown; owner?: unknown; api?: unknown; installId?: unknown }
  if (candidate.target !== "offscreen" || typeof candidate.owner !== "string") return false
  if (candidate.action === "start" || candidate.action === "cancel") return true
  return candidate.action === "stop" && typeof candidate.api === "string" && typeof candidate.installId === "string"
}

export function asOffscreenResponse(value: unknown): OffscreenResponse {
  if (typeof value === "object" && value !== null && "ok" in value) {
    const candidate = value as { ok?: unknown; error?: unknown; code?: unknown; text?: unknown; elapsedMs?: unknown; status?: unknown }
    const status = isStatus(candidate.status) ? candidate.status : undefined
    if (candidate.ok === true) {
      return {
        ok: true,
        text: typeof candidate.text === "string" ? candidate.text : undefined,
        elapsedMs: typeof candidate.elapsedMs === "number" ? candidate.elapsedMs : undefined,
        status,
      }
    }
    if (typeof candidate.error === "string" && candidate.error) {
      return { ok: false, error: candidate.error, code: typeof candidate.code === "string" ? candidate.code : undefined, status }
    }
  }
  return { ok: false, error: "Recording failed" }
}
