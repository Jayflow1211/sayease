import type { SceneId } from "./types.js"

const EN_ORDINALS = [
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
  "tenth",
]

const ZH_ORDINALS = ["第一", "第二", "第三", "第四", "第五", "第六", "第七", "第八", "第九", "第十"]

const LIST_INTRO_RE = /\b(?:steps|items|things|points|ways|reasons|parts|rules)\s*\.?$/i

function capitalizeFirst(s: string): string {
  const t = s.trim()
  if (!t) return ""
  return t.charAt(0).toUpperCase() + t.slice(1)
}

function splitFirstSentence(s: string): [string, string] {
  const match = s.match(/^([\s\S]*?[.!?。！？])\s*([\s\S]+)$/)
  if (!match) return [s.trim(), ""]
  return [match[1].trim(), match[2].trim()]
}

function matchOrdinalPositions(text: string, ordinals: string[], isChinese: boolean): Array<{ start: number; after: number }> {
  const positions: Array<{ start: number; after: number }> = []
  let searchFrom = 0

  for (const word of ordinals) {
    const re = isChinese
      ? new RegExp(`${word}[，,、：:\\s]*`)
      : new RegExp(`\\b${word}[,:\\s]+`, "i")
    const slice = text.slice(searchFrom)
    const m = re.exec(slice)
    if (!m) break
    const start = searchFrom + m.index
    const after = start + m[0].length
    // Require a clean start/boundary before the ordinal (avoid matching "at first" / "the second time").
    if (!isChinese && start > 0) {
      const before = text.slice(0, start)
      if (!/(?:^|[\s.!?:;,\n])$/.test(before)) break
      if (/\b(?:the|at|my|your|his|her|our|their|a|an|very)\s+$/i.test(before)) break
    }
    positions.push({ start, after })
    searchFrom = after
  }

  return positions
}

function formatFromPositions(text: string, positions: Array<{ start: number; after: number }>, isChinese: boolean): string {
  if (positions.length < 2) return text

  let intro = text.slice(0, positions[0].start).trim()
  const items: string[] = []
  for (let i = 0; i < positions.length - 1; i++) {
    const raw = text.slice(positions[i].after, positions[i + 1].start).replace(/[,;，；、\s]+$/, "")
    const clean = isChinese ? raw.trim() : capitalizeFirst(raw)
    if (!clean) return text
    items.push(clean)
  }

  const tail = text.slice(positions[positions.length - 1].after)
  const [lastRaw, closing] = splitFirstSentence(tail)
  const last = isChinese ? lastRaw.trim() : capitalizeFirst(lastRaw)
  if (!last) return text
  items.push(last)

  const blocks: string[] = []
  if (intro) {
    if (!isChinese && LIST_INTRO_RE.test(intro)) {
      intro = intro.replace(/[.:;\s]+$/, "") + ":"
    }
    blocks.push(intro)
  }
  for (let i = 0; i < items.length; i++) {
    blocks.push(`${i + 1}. ${items[i]}`)
  }
  if (closing) {
    blocks.push(closing)
  }
  return blocks.join("\n\n")
}

/**
 * Formats consecutive spoken enumerations ("First, ... Second, ... [N]th, ..." or
 * "第一... 第二... 第N...") of any length (2..10 items) into a numbered list with
 * blank lines between intro, items, and closing text.
 */
export function formatEnumeratedList(text: string): string {
  if (!text || /(?:^|\n)\s*1\.\s+/.test(text)) return text

  const enPos = matchOrdinalPositions(text, EN_ORDINALS, false)
  if (enPos.length >= 2) {
    return formatFromPositions(text, enPos, false)
  }

  const zhPos = matchOrdinalPositions(text, ZH_ORDINALS, true)
  if (zhPos.length >= 2) {
    return formatFromPositions(text, zhPos, true)
  }

  return text
}

/**
 * Applies strictly general formatting rules (no hardcoded product/benchmark names).
 * Joins split numeric multipliers like "5 k" -> "5k" and strips stray leading fillers.
 */
export function applyLocalFallbackFormat(text: string, scene: SceneId): string {
  if (!text || scene === "code") return text
  let out = text.replace(/^(?:um+|uh+|er+|hmm+|呃+)[,\s]+/i, "").trim()
  out = out.replace(/\$?\b(\d+(?:\.\d+)?)\s+([kKmMbB])\b(?=\s+(?:MRR|ARR|users?|visitors?|clicks?|views?|revenue|subscribers?|downloads?|a\s+month|per\s+month|\/mo)\b)/g, "$1$2")
  out = formatEnumeratedList(out)
  return out.trim()
}
