const MIC = 42
const SMALL = 28
const CLOSE = 20
const DOT = 14
const FIELD_GAP = 8
const GEAR_GAP = 6
const CLOSE_OUTSET = 8
const SCREEN_MARGIN = 4

const DICTATION_INPUT_TYPES = new Set(["text", "search", "email", "url", "tel"])
const EDITABLE_ATTR_VALUES = new Set(["", "true", "plaintext-only"])
const NO_SPACE_BEFORE_RE = /[\s\u200B-\u200D\uFEFF\u3000-\u303F\uFF00-\uFFEF\u4E00-\u9FFF([{"']$/
const NO_SPACE_AFTER_RE = /^[\u3000-\u303F\uFF00-\uFFEF\u4E00-\u9FFF.,!?;:)\]}]/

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

export function isContentEditableCandidate(
  tag: string,
  contentEditableAttr: string | null,
  isContentEditable: boolean,
  readOnly: boolean,
  excluded: boolean,
): boolean {
  if (!isContentEditable || readOnly || excluded) return false
  if (tag === "body" || tag === "html") return false
  if (contentEditableAttr === null) return false
  return EDITABLE_ATTR_VALUES.has(contentEditableAttr.toLowerCase())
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
  const heightClose = parent.height <= current.height + 64 && parent.height >= current.height - 12
  const shell = leftExtra <= 72 && rightExtra <= 96
  if (parent.width < 8 || parent.height < 8 || !wraps || !heightClose || !shell) {
    return { box: current, stop: true }
  }
  if (!chrome) return { box: current, stop: false }
  return { box: parent, stop: false }
}

export function widgetSpots(
  anchor: { left: number; firstLineCenter: number },
  viewport?: { width: number; height: number },
): Spots {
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
  if (viewport) {
    const maxRight = Math.max(spots.mic.x + spots.mic.size, spots.close.x + spots.close.size, spots.dot.x + spots.dot.size)
    const maxBottom = Math.max(spots.mic.y + spots.mic.size, spots.close.y + spots.close.size, spots.dot.y + spots.dot.size)
    const clampX = maxRight > viewport.width - SCREEN_MARGIN ? viewport.width - SCREEN_MARGIN - maxRight : 0
    const clampY = maxBottom > viewport.height - SCREEN_MARGIN ? viewport.height - SCREEN_MARGIN - maxBottom : 0
    if (clampX !== 0 || clampY !== 0) {
      spots.mic = shift(spots.mic, clampX, clampY)
      spots.close = shift(spots.close, clampX, clampY)
      spots.dot = shift(spots.dot, clampX, clampY)
    }
  }
  const gearLeft = spots.mic.x - GEAR_GAP - SMALL
  if (gearLeft >= SCREEN_MARGIN) {
    spots.gear = { x: gearLeft, y: spots.mic.y + (MIC - SMALL) / 2, size: SMALL }
  } else {
    const gearBelowY = spots.mic.y + MIC + GEAR_GAP
    const fitsBelow = !viewport || gearBelowY + SMALL <= viewport.height - SCREEN_MARGIN
    spots.gear = {
      x: spots.mic.x + (MIC - SMALL) / 2,
      y: fitsBelow ? gearBelowY : Math.max(SCREEN_MARGIN, spots.mic.y - GEAR_GAP - SMALL),
      size: SMALL,
    }
  }
  return spots
}

export function dictateText(before: string, transcript: string): string | null {
  const spoken = transcript.trim()
  if (!spoken) return null
  const needsSpace = before.length > 0 && !NO_SPACE_BEFORE_RE.test(before) && !NO_SPACE_AFTER_RE.test(spoken)
  return needsSpace ? ` ${spoken}` : spoken
}

export function dictateInsert(value: string, selectionStart: number, selectionEnd: number, transcript: string): Insertion | null {
  const caret = Math.max(0, Math.min(value.length, Math.max(selectionStart, selectionEnd)))
  const before = value.slice(0, caret)
  const text = dictateText(before, transcript)
  if (!text) return null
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
