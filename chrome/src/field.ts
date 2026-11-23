const MIC = 42
const SMALL = 28
const CLOSE = 20
const DOT = 14
const FIELD_GAP = 28
const GEAR_GAP = 8
const CLOSE_OUTSET = 8
const SCREEN_MARGIN = 4

const DICTATION_INPUT_TYPES = new Set(["text", "search", "email", "url", "tel"])

export type Spot = { x: number; y: number; size: number }

export type Spots = { mic: Spot; gear: Spot; close: Spot; dot: Spot }

export type Insertion = { text: string; caret: number; value: string }

export function isDictationCandidate(tag: string, type: string, disabled: boolean, readOnly: boolean): boolean {
  if (disabled || readOnly) return false
  if (tag === "textarea") return true
  if (tag !== "input") return false
  return DICTATION_INPUT_TYPES.has(type)
}

export function firstLineCenter(
  box: { top: number; height: number },
  metrics: { singleLine: boolean; borderTop: number; paddingTop: number; lineHeight: number },
): number {
  if (metrics.singleLine) return box.top + box.height / 2
  return box.top + metrics.borderTop + metrics.paddingTop + metrics.lineHeight / 2
}

export function widgetSpots(anchor: { left: number; firstLineCenter: number }): Spots {
  const micX = anchor.left - FIELD_GAP - MIC
  const micY = anchor.firstLineCenter - MIC / 2
  const spots: Spots = {
    mic: { x: micX, y: micY, size: MIC },
    gear: { x: micX + (MIC - SMALL) / 2, y: micY - GEAR_GAP - SMALL, size: SMALL },
    close: { x: micX - CLOSE_OUTSET, y: micY - CLOSE_OUTSET, size: CLOSE },
    dot: { x: micX + (MIC - DOT) / 2, y: anchor.firstLineCenter - DOT / 2, size: DOT },
  }
  const minX = Math.min(spots.mic.x, spots.gear.x, spots.close.x, spots.dot.x)
  const minY = Math.min(spots.mic.y, spots.gear.y, spots.close.y, spots.dot.y)
  const dx = minX < SCREEN_MARGIN ? SCREEN_MARGIN - minX : 0
  const dy = minY < SCREEN_MARGIN ? SCREEN_MARGIN - minY : 0
  if (dx === 0 && dy === 0) return spots
  return {
    mic: shift(spots.mic, dx, dy),
    gear: shift(spots.gear, dx, dy),
    close: shift(spots.close, dx, dy),
    dot: shift(spots.dot, dx, dy),
  }
}

export function dictateInsert(value: string, selectionStart: number, selectionEnd: number, transcript: string): Insertion | null {
  const spoken = transcript.trim()
  if (!spoken) return null
  const caret = Math.max(0, Math.min(value.length, Math.max(selectionStart, selectionEnd)))
  const before = value.slice(0, caret)
  const text = before.length > 0 && !/\s$/.test(before) ? ` ${spoken}` : spoken
  return {
    text,
    caret: before.length + text.length,
    value: before + text + value.slice(caret),
  }
}

export function needsOptionsPage(error: string): boolean {
  return /microphone|not allowed|denied|dismissed|permission/i.test(error)
}

function shift(spot: Spot, dx: number, dy: number): Spot {
  return { x: spot.x + dx, y: spot.y + dy, size: spot.size }
}
