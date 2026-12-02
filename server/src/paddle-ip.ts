const IPS_URL = "https://api.paddle.com/ips"
const CACHE_MS = 60 * 60 * 1000

type IpCache = { ipv4: string[]; fetchedAt: number }

let cache: IpCache | null = null

export function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".")
  if (parts.length !== 4) return null
  let value = 0
  for (const part of parts) {
    const octet = Number(part)
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) return null
    value = (value << 8) + octet
  }
  return value >>> 0
}

export function ipMatchesCidr(ip: string, cidr: string): boolean {
  const slash = cidr.indexOf("/")
  if (slash === -1) return false
  const network = cidr.slice(0, slash)
  const bits = Number(cidr.slice(slash + 1))
  if (!Number.isFinite(bits) || bits < 0 || bits > 32) return false
  const ipValue = ipv4ToInt(ip)
  const networkValue = ipv4ToInt(network)
  if (ipValue === null || networkValue === null) return false
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0
  return (ipValue & mask) === (networkValue & mask)
}

export async function isPaddleWebhookIp(ip: string | null, fetchFn: typeof fetch, now = Date.now()): Promise<boolean> {
  if (!ip) return false
  const cidrs = await paddleIpv4Cidrs(fetchFn, now)
  return cidrs.some((cidr) => ipMatchesCidr(ip, cidr))
}

async function paddleIpv4Cidrs(fetchFn: typeof fetch, now: number): Promise<string[]> {
  if (cache && now - cache.fetchedAt < CACHE_MS) return cache.ipv4
  const response = await fetchFn(IPS_URL)
  if (!response.ok) throw new Error("paddle_ips_unavailable")
  const payload = (await response.json()) as { data?: { ipv4_cidrs?: unknown } }
  const ipv4 = Array.isArray(payload.data?.ipv4_cidrs)
    ? payload.data.ipv4_cidrs.filter((cidr): cidr is string => typeof cidr === "string")
    : []
  if (ipv4.length === 0) throw new Error("paddle_ips_empty")
  cache = { ipv4, fetchedAt: now }
  return ipv4
}

export function clearPaddleIpCacheForTests(): void {
  cache = null
}