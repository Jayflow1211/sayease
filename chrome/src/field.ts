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

export type Spots = { mic: Spot; gear: Spot; close: Spot; dot: Spot; polish: Spot; undo: Spot }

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
    polish: { x: 0, y: 0, size: SMALL },
    undo: { x: 0, y: 0, size: SMALL },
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
  const polishX = spots.mic.x + (MIC - SMALL) / 2
  const polishBelowY = spots.mic.y + MIC + GEAR_GAP
  const polishFitsBelow = !viewport || polishBelowY + SMALL <= viewport.height - SCREEN_MARGIN
  spots.polish = {
    x: polishX,
    y: polishFitsBelow ? polishBelowY : Math.max(SCREEN_MARGIN, spots.mic.y - GEAR_GAP - SMALL),
    size: SMALL,
  }
  const undoBelowY = spots.polish.y + SMALL + GEAR_GAP
  const undoFitsBelow = polishFitsBelow && (!viewport || undoBelowY + SMALL <= viewport.height - SCREEN_MARGIN)
  const undoRightX = spots.polish.x + SMALL + GEAR_GAP
  const undoFitsRight = !viewport || undoRightX + SMALL <= viewport.width - SCREEN_MARGIN
  spots.undo = undoFitsBelow
    ? { x: polishX, y: undoBelowY, size: SMALL }
    : undoFitsRight
      ? { x: undoRightX, y: spots.polish.y, size: SMALL }
      : { x: Math.max(SCREEN_MARGIN, spots.polish.x - GEAR_GAP - SMALL), y: spots.polish.y, size: SMALL }

  const gearLeft = spots.mic.x - GEAR_GAP - SMALL
  if (gearLeft >= SCREEN_MARGIN) {
    spots.gear = { x: gearLeft, y: spots.mic.y + (MIC - SMALL) / 2, size: SMALL }
  } else {
    const gearAboveY = spots.mic.y - GEAR_GAP - SMALL
    const gearRightX = spots.mic.x + MIC + GEAR_GAP
    const gearFitsAbove = gearAboveY >= SCREEN_MARGIN
    const gearFitsRight = !viewport || gearRightX + SMALL <= viewport.width - SCREEN_MARGIN
    spots.gear = gearFitsAbove
      ? { x: polishX, y: gearAboveY, size: SMALL }
      : gearFitsRight
        ? { x: gearRightX, y: spots.mic.y + (MIC - SMALL) / 2, size: SMALL }
        : { x: polishX, y: Math.max(SCREEN_MARGIN, polishBelowY + SMALL + GEAR_GAP), size: SMALL }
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

export function replaceTextControl(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  replacement: string,
): { start: number; end: number; value: string; text: string } | null {
  const text = replacement.trim()
  if (!text) return null
  const start = Math.max(0, Math.min(value.length, Math.min(selectionStart, selectionEnd)))
  const end = Math.max(start, Math.min(value.length, Math.max(selectionStart, selectionEnd)))
  return {
    start,
    end: start + text.length,
    text,
    value: value.slice(0, start) + text + value.slice(end),
  }
}

export function polishAnchorSpots(
  selection: { left: number; top: number; right: number; bottom: number; endRight: number; endBottom: number },
  viewport: { width: number; height: number },
  menuSize: { width: number; height: number } = { width: 224, height: 224 },
): { polish: Spot; undo: Spot; menu: { x: number; y: number } } {
  const gap = 6
  const maxX = Math.max(SCREEN_MARGIN, viewport.width - SCREEN_MARGIN - SMALL)
  const maxY = Math.max(SCREEN_MARGIN, viewport.height - SCREEN_MARGIN - SMALL)
  let polishX = Math.min(maxX, Math.max(SCREEN_MARGIN, selection.endRight + 4))
  let polishY = selection.endBottom + 4
  if (polishY > maxY) {
    polishY = Math.max(SCREEN_MARGIN, selection.top - SMALL - 6)
  }
  const polish: Spot = { x: polishX, y: polishY, size: SMALL }

  const undoRightX = polish.x + SMALL + gap
  const undo: Spot = {
    x: undoRightX <= maxX ? undoRightX : Math.max(SCREEN_MARGIN, polish.x - SMALL - gap),
    y: polish.y,
    size: SMALL,
  }

  const menuMargin = 8
  const maxMenuX = Math.max(menuMargin, viewport.width - menuMargin - menuSize.width)
  const menuX = Math.min(maxMenuX, Math.max(menuMargin, polish.x - 12))
  const belowY = polish.y + SMALL + 8
  const fitsBelow = belowY + menuSize.height <= viewport.height - menuMargin
  const aboveY = selection.top - menuSize.height - 8
  const menuY = fitsBelow
    ? belowY
    : aboveY >= menuMargin
      ? aboveY
      : Math.max(menuMargin, viewport.height - menuMargin - menuSize.height)

  return { polish, undo, menu: { x: menuX, y: menuY } }
}

export type KeyLike = {
  code: string
  altKey?: boolean
  ctrlKey?: boolean
  metaKey?: boolean
  shiftKey?: boolean
  repeat?: boolean
  getModifierState?: (key: string) => boolean
}

export function createRightAltTracker(maxTapMs = 1_200, now: () => number = () => Date.now()): {
  onKeyDown(event: KeyLike): boolean
  onKeyUp(event: KeyLike): boolean
  reset(): void
} {
  let armed = false
  let pressedAt = 0

  return {
    onKeyDown(event: KeyLike): boolean {
      if (event.code === "AltRight") {
        if (event.repeat) return armed
        const altGraph = Boolean(event.getModifierState?.("AltGraph"))
        if (event.shiftKey || event.metaKey || (event.ctrlKey && !altGraph)) {
          armed = false
          return false
        }
        armed = true
        pressedAt = now()
        return true
      }
      if (armed) {
        // Windows AltGr keyboards synthesize ControlLeft alongside AltRight
        const isSyntheticAltGrCtrl = event.code === "ControlLeft" && Boolean(event.getModifierState?.("AltGraph"))
        if (!isSyntheticAltGrCtrl) armed = false
      }
      return false
    },
    onKeyUp(event: KeyLike): boolean {
      if (event.code !== "AltRight") return false
      if (!armed) return false
      armed = false
      return now() - pressedAt <= maxTapMs
    },
    reset(): void {
      armed = false
      pressedAt = 0
    },
  }
}

export function dictionaryCandidate(text: string): string | null {
  const cleaned = text
    .trim()
    .replace(/^["'`.,!?;:()[\]{}<>，。！？；：（）【】《》“”‘’]+|["'`.,!?;:()[\]{}<>，。！？；：（）【】《》“”‘’]+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
  if (cleaned.length < 2 || cleaned.length > 32) return null
  if (/[\r\n]/.test(cleaned)) return null
  const words = cleaned.split(" ")
  if (words.length > 3) return null
  const cjk = cleaned.match(/[\u4e00-\u9fff]/g)?.length ?? 0
  if (cjk > 12) return null
  return cleaned
}

export function needsOptionsPage(error: string): boolean {
  return /microphone|not allowed|denied|dismissed|permission/i.test(error)
}

function shift(spot: Spot, dx: number, dy: number): Spot {
  return { x: spot.x + dx, y: spot.y + dy, size: spot.size }
}
