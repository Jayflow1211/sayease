const MIC = 42
const SMALL = 28
const CLOSE = 20
const DOT = 14
const FIELD_GAP = 8
const GEAR_GAP = 6
const CLOSE_OUTSET = 8
const SCREEN_MARGIN = 4

const DICTATION_INPUT_TYPES = new Set(["text", "search", "email", "url", "tel"])

export type Spot = { x: number; y: number; size: number }

export type EdgeBox = { left: number; top: number; right: number; bottom: number; width: number; height: number }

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

export function outerFieldEdge(current: EdgeBox, parent: EdgeBox, chrome: boolean): { box: EdgeBox; stop: boolean } {
  const leftExtra = current.left - parent.left
  const rightExtra = parent.right - current.right
  const wraps = leftExtra >= -1 && rightExtra >= -1
  const heightClose = parent.height <= current.height + 32 && parent.height >= current.height - 12
  const shell = leftExtra <= 48 && rightExtra <= 56
  if (parent.width < 8 || parent.height < 8 || !wraps || !heightClose || !shell) {
    return { box: current, stop: true }
  }
  if (!chrome) return { box: current, stop: false }
  return { box: parent, stop: false }
}

export function widgetSpots(anchor: { left: number; firstLineCenter: number }): Spots {
  const micX = anchor.left - FIELD_GAP - MIC
  let micY = anchor.firstLineCenter - MIC / 2
  let closeY = micY - CLOSE_OUTSET
  let dotY = anchor.firstLineCenter - DOT / 2
  const lift = Math.min(micY, closeY, dotY)
  const dy = lift < SCREEN_MARGIN ? SCREEN_MARGIN - lift : 0
  micY += dy
  closeY += dy
  dotY += dy
  const spots: Spots = {
    mic: { x: micX, y: micY, size: MIC },
    gear: { x: 0, y: 0, size: SMALL },
    close: { x: micX - CLOSE_OUTSET, y: closeY, size: CLOSE },
    dot: { x: micX + (MIC - DOT) / 2, y: dotY, size: DOT },
  }
  const minX = Math.min(spots.mic.x, spots.close.x, spots.dot.x)
  const dx = minX < SCREEN_MARGIN ? SCREEN_MARGIN - minX : 0
  if (dx !== 0) {
    spots.mic = shift(spots.mic, dx, 0)
    spots.close = shift(spots.close, dx, 0)
    spots.dot = shift(spots.dot, dx, 0)
  }
  const gearLeft = spots.mic.x - GEAR_GAP - SMALL
  if (gearLeft >= SCREEN_MARGIN) {
    spots.gear = { x: gearLeft, y: spots.mic.y + (MIC - SMALL) / 2, size: SMALL }
  } else {
    spots.gear = { x: spots.mic.x + (MIC - SMALL) / 2, y: spots.mic.y + MIC + GEAR_GAP, size: SMALL }
  }
  return spots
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
