const LICENSE_API = "https://api.lemonsqueezy.com/v1/licenses"

export type LicenseResult = {
  ok: boolean
  error?: string
  instanceId?: string
  variantId?: string
  storeId?: string
  expiresAt?: number | null
}

export async function verifySignature(body: string, signature: string | null, secret: string): Promise<boolean> {
  if (!signature || !secret) return false
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)))
  const expected = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("")
  if (expected.length !== signature.length) return false
  let diff = 0
  for (let index = 0; index < expected.length; index += 1) diff |= expected.charCodeAt(index) ^ signature.charCodeAt(index)
  return diff === 0
}

export async function activateLicense(licenseKey: string, instanceName: string, fetchImpl: typeof fetch): Promise<LicenseResult> {
  return callLicenseApi("activate", { license_key: licenseKey, instance_name: instanceName }, fetchImpl)
}

export async function validateLicense(licenseKey: string, instanceId: string, fetchImpl: typeof fetch): Promise<LicenseResult> {
  return callLicenseApi("validate", { license_key: licenseKey, instance_id: instanceId }, fetchImpl)
}

async function callLicenseApi(action: "activate" | "validate", fields: Record<string, string>, fetchImpl: typeof fetch): Promise<LicenseResult> {
  const response = await fetchImpl(`${LICENSE_API}/${action}`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
  })
  const payload = (await response.json().catch(() => ({}))) as {
    activated?: boolean
    valid?: boolean
    error?: string | null
    license_key?: { status?: string; expires_at?: string | null }
    instance?: { id?: string } | null
    meta?: { store_id?: number | string; variant_id?: number | string }
  }
  const accepted = action === "activate" ? payload.activated === true : payload.valid === true
  const active = payload.license_key?.status === "active"
  if (!accepted || !active) return { ok: false, error: payload.error || "This license key is not active." }
  const expires = Date.parse(payload.license_key?.expires_at ?? "")
  return {
    ok: true,
    instanceId: payload.instance?.id ?? fields.instance_id,
    variantId: payload.meta?.variant_id === undefined ? undefined : String(payload.meta.variant_id),
    storeId: payload.meta?.store_id === undefined ? undefined : String(payload.meta.store_id),
    expiresAt: Number.isFinite(expires) ? expires : null,
  }
}
